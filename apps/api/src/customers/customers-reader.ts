import {
  CRM_TAGS_SUGGESTED,
  type CrmTagsResponse,
  type CustomerCard,
  type CustomerConversation,
  type CustomerDeal,
  DEAL_NOTES_MAX,
  type DealNoteView,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  conversations,
  customerIdentities,
  customerNotes,
  customers,
  customerTags,
  deals,
  managers,
  whatsappAccounts,
} from '../db/schema.js';
import { changesOf } from './customer-changes.js';
import { phonesOf } from './customers-store.js';
import { survivorOf } from './merged-customers.js';

const managerOf = (id: string | null, name: string | null) =>
  id === null || name === null ? null : { id, name };

/**
 * The card of a customer (stage 8, part 8; the spec of the CRM, sections 7, 8.6 and 11.1). The
 * notes and the tags of an erased customer are gone with the erasure; they are not asked for at
 * all, and the card keeps the accounts: the deals and which conversations there were.
 */
@Injectable()
export class CustomersReader {
  constructor(@InjectDb() private readonly db: Db) {}

  /**
   * The card; undefined when there is no such customer. Of a record merged into another (part 9)
   * — the card of the one that stayed: the panel goes on to its address.
   */
  async card(id: string): Promise<CustomerCard | undefined> {
    return withoutCustomerData('read a customer', async () => {
      const [customer] = await this.db.select().from(customers).where(eq(customers.id, id));
      if (customer === undefined) {
        const survivor = await survivorOf(this.db, id);
        return survivor === id ? undefined : this.card(survivor);
      }
      const erased = customer.erasedAt !== null;
      const [tags, notes, chats, ownDeals, changes, username, holders] = await Promise.all([
        erased
          ? Promise.resolve([])
          : this.db
              .select({ tag: customerTags.tag })
              .from(customerTags)
              .where(eq(customerTags.customerId, id))
              .orderBy(asc(customerTags.tag)),
        erased
          ? Promise.resolve([])
          : this.db
              .select({
                id: customerNotes.id,
                dealId: customerNotes.dealId,
                managerId: managers.id,
                managerName: managers.name,
                text: customerNotes.text,
                createdAt: customerNotes.createdAt,
              })
              .from(customerNotes)
              .leftJoin(managers, eq(managers.id, customerNotes.managerId))
              .where(eq(customerNotes.customerId, id))
              .orderBy(desc(customerNotes.createdAt), desc(customerNotes.id))
              .limit(DEAL_NOTES_MAX),
        this.db
          .select({
            id: conversations.id,
            channel: conversations.channel,
            status: conversations.status,
            mode: conversations.mode,
            lastMessageAt: conversations.lastMessageAt,
            account: conversations.account,
            accountName: whatsappAccounts.name,
          })
          .from(conversations)
          .leftJoin(whatsappAccounts, eq(whatsappAccounts.id, conversations.account))
          .where(eq(conversations.customerId, id))
          .orderBy(sql`${conversations.lastMessageAt} desc nulls last`, asc(conversations.id)),
        this.db
          .select({
            id: deals.id,
            stage: deals.stage,
            destination: deals.destination,
            tripFrom: deals.tripFrom,
            tripTo: deals.tripTo,
            amount: deals.amount,
            currency: deals.currency,
            lostReason: deals.lostReason,
            closedAt: deals.closedAt,
            createdAt: deals.createdAt,
          })
          .from(deals)
          .where(eq(deals.customerId, id))
          .orderBy(desc(deals.createdAt), desc(deals.id)),
        erased ? Promise.resolve([]) : changesOf(this.db, id),
        // The username Instagram gave, for a customer no manager wrote one for.
        erased || customer.instagram !== null
          ? Promise.resolve([])
          : this.db
              .select({ username: customerIdentities.externalId })
              .from(customerIdentities)
              .where(
                and(
                  eq(customerIdentities.customerId, id),
                  eq(customerIdentities.kind, 'instagram_username'),
                ),
              )
              .orderBy(asc(customerIdentities.createdAt))
              .limit(1),
        // The holder of the customer (stage 10, part 57): every deal shows it.
        customer.managerId === null
          ? Promise.resolve([])
          : this.db
              .select({ id: managers.id, name: managers.name })
              .from(managers)
              .where(eq(managers.id, customer.managerId)),
      ]);
      const holder = holders[0] ?? null;
      // Who marked «Не клиент» (stage 10, part 106): read only for a contact marked.
      const [marker] =
        customer.notCustomerBy === null
          ? []
          : await this.db
              .select({ id: managers.id, name: managers.name })
              .from(managers)
              .where(eq(managers.id, customer.notCustomerBy));
      return {
        customer: {
          id: customer.id,
          name: customer.name,
          manualName: customer.manualName,
          phone: customer.phone,
          contactName: customer.contactName,
          whatsappName: customer.whatsappName,
          avatarUrl: avatarUrlOf(customer.id, customer.avatarKey, customer.profileCheckedAt),
          erasedAt: customer.erasedAt?.toISOString() ?? null,
        },
        phones: erased ? [] : phonesOf(customer),
        instagram: erased ? null : (customer.instagram ?? username[0]?.username ?? null),
        email: erased ? null : customer.email,
        birthday: erased ? null : customer.birthday,
        city: erased ? null : customer.city,
        archivedAt: customer.archivedAt?.toISOString() ?? null,
        changes,
        source: customer.source,
        sourceNote: erased ? null : customer.sourceNote,
        aiOff: customer.aiOff,
        notCustomer:
          customer.notCustomer === null || customer.notCustomerAt === null
            ? null
            : {
                kind: customer.notCustomer,
                note: erased ? null : customer.notCustomerNote,
                at: customer.notCustomerAt.toISOString(),
                by: marker ?? null,
              },
        assignedManager: holder,
        tags: tags.map((row) => row.tag),
        notes: notes.map((note): DealNoteView => ({
          id: note.id,
          dealId: note.dealId,
          manager: managerOf(note.managerId, note.managerName),
          text: note.text,
          createdAt: note.createdAt.toISOString(),
        })),
        conversations: chats.map((chat): CustomerConversation => ({
          id: chat.id,
          channel: chat.channel,
          status: chat.status,
          mode: chat.mode,
          lastMessageAt: chat.lastMessageAt?.toISOString() ?? null,
          // The number of WhatsApp of the conversation (stage 10, part 54).
          whatsappNumber:
            chat.channel === 'whatsapp'
              ? { id: chat.account, name: chat.accountName ?? String(chat.account) }
              : null,
        })),
        deals: ownDeals.map((deal): CustomerDeal => ({
          id: deal.id,
          stage: deal.stage,
          destination: deal.destination,
          tripFrom: deal.tripFrom,
          tripTo: deal.tripTo,
          amount: deal.amount,
          currency: deal.currency,
          lostReason: deal.lostReason,
          assignedManager: holder,
          closedAt: deal.closedAt?.toISOString() ?? null,
          createdAt: deal.createdAt.toISOString(),
        })),
        createdAt: customer.createdAt.toISOString(),
      };
    });
  }

  /** The tags to suggest, first by the alphabet; nothing but the tags. */
  async tags(prefix: string | undefined): Promise<CrmTagsResponse> {
    const rows = await withoutCustomerData('read the tags', () =>
      this.db
        .selectDistinct({ tag: customerTags.tag })
        .from(customerTags)
        .where(prefix === undefined ? undefined : sql`starts_with(${customerTags.tag}, ${prefix})`)
        .orderBy(asc(customerTags.tag))
        .limit(CRM_TAGS_SUGGESTED),
    );
    return { tags: rows.map((row) => row.tag) };
  }
}
