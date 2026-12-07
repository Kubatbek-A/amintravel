import { numberNameOfConversation } from '../channels/whatsapp/whatsapp-accounts.js';
import {
  type DealCard,
  type DealEventView,
  DEAL_EVENTS_MAX,
  DEAL_NOTES_MAX,
  type DealLeadView,
  type DealNoteView,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  conversations,
  customerNotes,
  dealEvents,
  deals,
  leads,
  managers,
  offers,
} from '../db/schema.js';
import { DealsReader } from './deals-reader.js';
import {
  LEAD_CHECK_IN,
  LEAD_HOTEL,
  LEAD_NIGHTS,
  LEAD_PRICE,
  LEAD_RESORT,
} from '../leads/lead-fields.js';

const managerOf = (id: string | null, name: string | null) =>
  id === null || name === null ? null : { id, name };

/**
 * The card of a deal (stage 8, part 3; the spec of the CRM, section 7): the row of the list, the
 * customer's conversations and notes, the deal's leads with the main one (section 4.1) and the
 * latest of its history. A lead here is short: the name and the number stay in its own card.
 */
@Injectable()
export class DealCardReader {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly reader: DealsReader,
  ) {}

  /** The card; undefined when there is no such deal. */
  async card(id: string): Promise<DealCard | undefined> {
    const summary = await this.reader.one(id);
    if (summary === undefined) return undefined;
    return withoutCustomerData('read a deal', async () => {
      const [[own], chats, dealLeads, notes, events] = await Promise.all([
        this.db
          .select({
            previousDealId: deals.previousDealId,
            touchedAt: deals.touchedAt,
            detailsByManager: deals.detailsByManager,
            lostComment: deals.lostComment,
            lostFromStage: deals.lostFromStage,
          })
          .from(deals)
          .where(eq(deals.id, id)),
        this.db
          .select({
            id: conversations.id,
            channel: conversations.channel,
            status: conversations.status,
            numberName: numberNameOfConversation,
          })
          .from(conversations)
          .where(eq(conversations.customerId, summary.customer.id))
          .orderBy(asc(conversations.channel), asc(conversations.account)),
        this.db
          .select({
            id: leads.id,
            status: leads.status,
            hotel: LEAD_HOTEL,
            resort: LEAD_RESORT,
            checkIn: LEAD_CHECK_IN,
            nights: LEAD_NIGHTS,
            price: LEAD_PRICE,
            currency: leads.currency,
            createdAt: leads.createdAt,
          })
          .from(leads)
          .leftJoin(offers, eq(offers.id, leads.offerId))
          .where(eq(leads.dealId, id))
          .orderBy(desc(leads.createdAt), desc(leads.id)),
        this.db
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
          .where(eq(customerNotes.customerId, summary.customer.id))
          .orderBy(desc(customerNotes.createdAt), desc(customerNotes.id))
          .limit(DEAL_NOTES_MAX),
        this.db
          .select({
            id: dealEvents.id,
            at: dealEvents.at,
            kind: dealEvents.kind,
            actor: dealEvents.actor,
            managerId: managers.id,
            managerName: managers.name,
            fromStage: dealEvents.fromStage,
            toStage: dealEvents.toStage,
            fact: dealEvents.fact,
            comment: dealEvents.comment,
          })
          .from(dealEvents)
          .leftJoin(managers, eq(managers.id, dealEvents.managerId))
          .where(eq(dealEvents.dealId, id))
          .orderBy(desc(dealEvents.at), desc(dealEvents.id))
          .limit(DEAL_EVENTS_MAX),
      ]);
      if (own === undefined) return undefined;
      // The rule of section 4.1 over the leads as read: newest first.
      const main =
        dealLeads.find((lead) => lead.status === 'paid') ??
        dealLeads.find((lead) => lead.status !== 'cancelled');
      return {
        ...summary,
        previousDealId: own.previousDealId,
        touchedAt: own.touchedAt.toISOString(),
        detailsByManager: own.detailsByManager,
        lostComment: own.lostComment,
        lostFromStage: own.lostFromStage,
        conversations: chats,
        mainLeadId: main?.id ?? null,
        leads: dealLeads.map((lead): DealLeadView => ({
          id: lead.id,
          status: lead.status,
          hotel: lead.hotel,
          resort: lead.resort,
          checkIn: lead.checkIn,
          nights: lead.nights,
          price: lead.price,
          currency: lead.currency,
          createdAt: lead.createdAt.toISOString(),
        })),
        notes: notes.map((note): DealNoteView => ({
          id: note.id,
          dealId: note.dealId,
          manager: managerOf(note.managerId, note.managerName),
          text: note.text,
          createdAt: note.createdAt.toISOString(),
        })),
        events: events.reverse().map((event): DealEventView => ({
          id: event.id,
          at: event.at.toISOString(),
          kind: event.kind,
          actor: event.actor,
          manager: managerOf(event.managerId, event.managerName),
          fromStage: event.fromStage,
          toStage: event.toStage,
          fact: event.fact,
          comment: event.comment,
        })),
      };
    });
  }
}
