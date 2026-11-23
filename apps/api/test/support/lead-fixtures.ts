import type { SearchQuery } from '@amin/contracts';
import { inArray, like } from 'drizzle-orm';
import type { Db } from '../../src/db/client.js';
import {
  conversations,
  customerNotes,
  customers,
  deals,
  leads,
  type NewLead,
  offers,
  searches,
} from '../../src/db/schema.js';

/** The query a test search is stored with: only its hash matters to the tests. */
const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

/**
 * What the tests of the leads write, and how it goes again: the customers (their conversations,
 * messages and leads go with them, the leads first: they hold their conversation, customer and
 * offer) and the searches whose hash starts with `hashPrefix`.
 */
export class LeadFixtures {
  readonly customerIds: string[] = [];
  #searches = 0;

  constructor(
    private readonly db: Db,
    private readonly hashPrefix: string,
  ) {}

  /** A customer and their conversation of WhatsApp, in `mode`. */
  async conversation(
    values: {
      phone?: string;
      name?: string;
      mode?: 'ai' | 'human';
      /** The channel of the conversation (stage 10, part 26); none — WhatsApp. */
      channel?: 'whatsapp' | 'instagram';
    } = {},
  ): Promise<{ id: string; customerId: string }> {
    const [customer] = await this.db
      .insert(customers)
      .values({ phone: values.phone ?? null, name: values.name ?? null })
      .returning({ id: customers.id });
    this.customerIds.push(customer!.id);
    const [conversation] = await this.db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: values.channel ?? 'whatsapp',
        mode: values.mode ?? 'ai',
      })
      .returning({ id: conversations.id, customerId: conversations.customerId });
    return conversation!;
  }

  /** A search with `count` offers of the supplier, the first at `price`; their ids, cheapest first. */
  async offers(supplierId: string, count = 1, price = 1_000): Promise<string[]> {
    const [search] = await this.db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${this.hashPrefix}${(this.#searches += 1)}`,
        partial: false,
        resultCount: count,
        supplierResults: [],
        durationMs: 10,
      })
      .returning({ id: searches.id });
    const rows = await this.db
      .insert(offers)
      .values(
        Array.from({ length: count }, (_, index) => ({
          searchId: search!.id,
          rank: index + 1,
          supplierId,
          externalOfferId: `0x${index}`,
          request: {},
          hotelExternalId: '1',
          hotelName: `Hotel ${index + 1}`,
          resortExternalId: '2',
          resortName: 'Кемер',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: price + index,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
        })),
      )
      .returning({ id: offers.id });
    return rows.map((row) => row.id);
  }

  /** A lead of the AI on the offer, as `create_lead` makes one, with `overrides`. */
  async lead(
    conversation: { id: string; customerId: string },
    offerId: string,
    overrides: Partial<NewLead> = {},
  ): Promise<string> {
    const [row] = await this.db
      .insert(leads)
      .values({
        conversationId: conversation.id,
        customerId: conversation.customerId,
        offerId,
        source: 'ai',
        priceAtSearch: 1_000,
        priceAtRecheck: 1_000,
        recheckStatus: 'same',
        currency: 'USD',
        customerName: 'Айгуль',
        phone: '996555123456',
        ...overrides,
      })
      .returning({ id: leads.id });
    return row!.id;
  }

  /** Removes what the tests wrote. */
  async clear(): Promise<void> {
    if (this.customerIds.length > 0) {
      await this.db.delete(leads).where(inArray(leads.customerId, this.customerIds));
      await this.db
        .delete(customerNotes)
        .where(inArray(customerNotes.customerId, this.customerIds));
      await this.db.delete(deals).where(inArray(deals.customerId, this.customerIds));
      await this.db
        .delete(conversations)
        .where(inArray(conversations.customerId, this.customerIds));
      await this.db.delete(customers).where(inArray(customers.id, this.customerIds));
      this.customerIds.length = 0;
    }
    await this.db.delete(searches).where(like(searches.queryHash, `${this.hashPrefix}%`));
  }
}
