import { randomBytes } from 'node:crypto';
import type { RecheckResponse, RecheckStatus } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiLeads } from '../src/ai/ai-leads.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { formatMoney } from '../src/ai/ai-format.js';
import { ROOMS_RAW_KEY } from '../src/ai/room-search.js';
import { customerIdentities, leadEvents, leads, offers, suppliers } from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** A number of this file: tests of other files never use it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** The supplier as the recheck sees it: what it answers next, and what it was asked. */
class FakeRecheck {
  readonly asked: string[] = [];
  status: RecheckStatus = 'same';
  newPrice: number | null = 1_000;
  newCurrency = 'USD';

  recheck(offerId: string): Promise<RecheckResponse | undefined> {
    this.asked.push(offerId);
    const found = this.status === 'same' || this.status === 'changed';
    return Promise.resolve({
      offerId,
      status: this.status,
      price: 1_000,
      currency: 'USD',
      newPrice: found ? this.newPrice : null,
      newCurrency: found ? this.newCurrency : null,
      newPriceKgs: found && this.newPrice !== null ? this.newPrice * 87.5 : null,
      kgsRate: found ? 87.5 : null,
      error: null,
      checkedAt: new Date().toISOString(),
    });
  }
}

/**
 * The leads the AI makes (stage 4, part 3; spec, section 7 «Заявка»), with the supplier's recheck
 * played by a fake: the four outcomes, one lead however often it is asked, the phone of the channel.
 */
describe('the leads of the AI', () => {
  let pool: pg.Pool;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompasId: string;
  let recheck: FakeRecheck;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  const aiLeads = () =>
    new AiLeads(db, pool, new ConversationOffers(db, pool), recheck, {
      info: (fields, message) => lines.push({ fields, message }),
    });
  /**
   * A conversation of a customer WhatsApp names by a number (or only by a LID), shown `count`
   * offers as №1, №2, …
   */
  const shownOffers = async (count = 1, identity: 'phone' | 'lid' = 'phone') => {
    const phone = numberOf();
    const conversation = await fixtures.conversation(identity === 'phone' ? { phone } : {});
    await db.insert(customerIdentities).values({
      customerId: conversation.customerId,
      channel: 'whatsapp',
      kind: identity,
      externalId: identity === 'phone' ? phone : `lid${phone}`,
    });
    const offerIds = await fixtures.offers(kompasId, count);
    await new ConversationOffers(db, pool).number(conversation.id, offerIds);
    return { conversation, offerIds, phone };
  };
  const leadsOf = (conversationId: string) =>
    db.select().from(leads).where(eq(leads.conversationId, conversationId));
  const take = (conversationId: string, offer = '№1', acceptedPrice: string | null = null) =>
    aiLeads().create({ conversationId, offer, customerName: ' Айгуль ', acceptedPrice });

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-ai-leads-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    await fixtures.clear();
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('rechecks each room of a variant of several rooms, the price the sum, and writes the rooms in the note of the lead (stage 10, part 13)', async () => {
    /** №1 — a variant of two rooms for four: the offers of №2 and №3 are its rooms. */
    const roomsShown = async () => {
      const shown = await shownOffers(3);
      const part = (offerId: string, room: string) => ({
        offerId,
        adults: 2,
        childrenAges: [],
        room,
        meal: 'AI',
        price: 1_000,
        currency: 'USD',
        priceKgs: null,
      });
      await db
        .update(offers)
        .set({
          price: 2_000,
          adults: 4,
          raw: {
            [ROOMS_RAW_KEY]: [
              part(shown.offerIds[1]!, 'Standard'),
              part(shown.offerIds[2]!, 'Superior'),
            ],
          },
        })
        .where(eq(offers.id, shown.offerIds[0]!));
      return shown;
    };
    recheck = new FakeRecheck();
    const same = await roomsShown();

    const outcome = await take(same.conversation.id);

    const [lead] = await leadsOf(same.conversation.id);
    expect(outcome).toMatchObject({ kind: 'created', recheck: 'same', price: 2_000 });
    expect([...recheck.asked].sort()).toEqual([same.offerIds[1], same.offerIds[2]].sort());
    expect(lead).toMatchObject({
      offerId: same.offerIds[0],
      priceAtSearch: 2_000,
      priceAtRecheck: 2_000,
      recheckStatus: 'same',
      note: [
        `Номера (2), всего ${formatMoney(2_000, 'USD')}:`,
        `1) 2 взрослых — Standard, AI — ${formatMoney(1_000, 'USD')}`,
        `2) 2 взрослых — Superior, AI — ${formatMoney(1_000, 'USD')}`,
      ].join('\n'),
    });

    // A new price of a room: the sum is asked of the customer first.
    recheck = new FakeRecheck();
    recheck.status = 'changed';
    recheck.newPrice = 1_100;
    const changed = await roomsShown();
    expect(await take(changed.conversation.id)).toEqual({
      kind: 'price_changed',
      price: 2_000,
      currency: 'USD',
      newPrice: 2_200,
      newPriceKgs: 192_500,
    });
    expect(await take(changed.conversation.id, '№1', formatMoney(2_200, 'USD'))).toMatchObject({
      kind: 'created',
      recheck: 'changed',
      price: 2_200,
    });
    const [agreed] = await leadsOf(changed.conversation.id);
    expect(agreed!.note).toContain(
      `Номера (2), всего ${formatMoney(2_200, 'USD')} (после перепроверки; цены номеров — при подборе):`,
    );

    // A room gone: no lead.
    recheck = new FakeRecheck();
    recheck.status = 'unavailable';
    const gone = await roomsShown();
    expect(await take(gone.conversation.id)).toEqual({ kind: 'unavailable' });
  });

  it.each([
    ['the price of a room', 1_100],
    ['the sum of the rooms', 2_200],
  ])(
    'asks the new price of a room of rooms alike, and takes the consent to %s, not to the old one (stage 10, part 18)',
    async (_name, agreed) => {
      recheck = new FakeRecheck();
      recheck.status = 'changed';
      recheck.newPrice = 1_100;
      const shown = await shownOffers(2);
      const room = {
        offerId: shown.offerIds[1]!,
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        meal: 'AI',
        price: 1_000,
        currency: 'USD',
        priceKgs: null,
      };
      await db
        .update(offers)
        .set({ price: 2_000, adults: 4, raw: { [ROOMS_RAW_KEY]: [room, room] } })
        .where(eq(offers.id, shown.offerIds[0]!));
      const id = shown.conversation.id;

      expect(await take(id)).toEqual({
        kind: 'price_changed',
        price: 2_000,
        currency: 'USD',
        newPrice: 2_200,
        newPriceKgs: 192_500,
        rooms: 2,
      });
      expect(recheck.asked).toEqual([shown.offerIds[1]]);
      // The old price of a room is no consent.
      expect(await take(id, '№1', formatMoney(1_000, 'USD'))).toMatchObject({
        kind: 'price_changed',
      });
      expect(await take(id, '№1', formatMoney(agreed, 'USD'))).toMatchObject({
        kind: 'created',
        recheck: 'changed',
        price: 2_200,
      });
      const [lead] = await leadsOf(id);
      expect(lead!.note).toContain(`Номера (2), всего ${formatMoney(2_200, 'USD')}`);
    },
  );

  it('writes in the note of the lead the children’s ages the AI took itself (stage 10, part 22)', async () => {
    recheck = new FakeRecheck();
    const { conversation } = await shownOffers(1);

    await aiLeads().create({
      conversationId: conversation.id,
      offer: '№1',
      customerName: 'Айгуль',
      acceptedPrice: null,
      assumedChildrenAges: [11, 11, 11, 11],
    });

    const [lead] = await leadsOf(conversation.id);
    expect(lead!.note).toBe('Возраст детей не уточнён, посчитано как 11 лет.');
  });

  it('writes in the note of the lead the price of the tour, the required extras by room and the total, and gives the total (stage 10, part 41)', async () => {
    recheck = new FakeRecheck();
    const { conversation } = await shownOffers(1);

    const outcome = await aiLeads().create({
      conversationId: conversation.id,
      offer: '№1',
      customerName: 'Айгуль',
      acceptedPrice: null,
      charges: {
        status: 'found',
        complete: true,
        tour: 1_000,
        currency: 'USD',
        total: 1_350,
        required: [
          {
            name: 'TR: NEW YEAR GALA DINNER',
            date: '2026-12-31',
            amount: 350,
            currency: 'USD',
            rooms: [200, 150],
            dinner: true,
          },
        ],
        otherCurrency: [],
        optional: [],
        dinner: 'required',
      },
    });

    const [lead] = await leadsOf(conversation.id);
    expect(lead!.note).toContain(
      'Обязательные доплаты: New Year Gala Dinner 31.12 - 350 USD (номер 1 - 200 USD, номер 2 - 150 USD)',
    );
    expect(lead!.note).toMatch(
      /^Цена тура: .+\nОбязательные доплаты: .+\nИтого с обязательными доплатами: /u,
    );
    expect(outcome).toMatchObject({ kind: 'created' });
    if (outcome.kind === 'created') expect(outcome.total).toBe(outcome.price + 350);
  });

  it('makes a lead of an excursion tour: no offer, its tour, date and party; once for a tour and a date (stage 10, part 97)', async () => {
    recheck = new FakeRecheck();
    const { conversation, phone } = await shownOffers();
    const date = { departsOn: '2099-01-02', price: 599, currency: 'USD' as const };
    const tour = {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: '250-300 $ с взрослого',
      singleFee: null,
      program: null,
      partner: 'Принимающая компания',
      note: null,
      dates: [date],
    };
    const take = () =>
      aiLeads().createExcursion({
        conversationId: conversation.id,
        tour,
        date,
        customerName: ' Айгуль ',
        adults: 2,
        childrenAges: [],
      });

    const [first, again] = await Promise.all([take(), take()]);
    const other = await aiLeads().createExcursion({
      conversationId: conversation.id,
      tour,
      date: { ...date, departsOn: '2099-01-04' },
      customerName: 'Айгуль',
      adults: 2,
      childrenAges: [],
    });

    const rows = (await leadsOf(conversation.id)).sort((a, b) =>
      String(a.checkIn).localeCompare(String(b.checkIn)),
    );
    expect(rows).toHaveLength(2);
    expect([first.kind, again.kind].sort()).toEqual(['created', 'exists']);
    expect(other.kind).toBe('created');
    expect(rows[0]).toMatchObject({
      offerId: null,
      source: 'excursion',
      status: 'new',
      priceAtSearch: 599,
      priceAtRecheck: null,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Айгуль',
      phone,
      hotelName: 'Экскурсионный тур «Великолепный век»',
      resortName: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      checkIn: '2099-01-02',
      nights: 7,
      adults: 2,
      childrenAges: [],
      amount: null,
    });
    expect(rows[0]!.note).toContain('Принимающая компания: Принимающая компания.');
    expect(
      await db.select().from(leadEvents).where(eq(leadEvents.leadId, rows[0]!.id)),
    ).toHaveLength(1);
    expect(recheck.asked).toEqual([]);
  });

  it('makes a lead of an offer at the same price, with the phone of the channel and its first event', async () => {
    recheck = new FakeRecheck();
    recheck.newPrice = 1_001;
    const { conversation, offerIds, phone } = await shownOffers(2);

    const outcome = await take(conversation.id, 't2');

    const [lead] = await leadsOf(conversation.id);
    expect(outcome).toEqual({
      kind: 'created',
      leadId: lead!.id,
      status: 'new',
      recheck: 'same',
      price: 1_001,
      currency: 'USD',
      priceKgs: 87_587.5,
    });
    expect(lead).toMatchObject({
      customerId: conversation.customerId,
      offerId: offerIds[1],
      source: 'ai',
      status: 'new',
      priceAtSearch: 1_001,
      priceAtRecheck: 1_001,
      recheckStatus: 'same',
      currency: 'USD',
      customerName: 'Айгуль',
      phone,
      formerManagerId: null,
      note: null,
    });
    expect(recheck.asked).toEqual([offerIds[1]]);
    expect(
      await db
        .select({ from: leadEvents.fromStatus, to: leadEvents.toStatus, by: leadEvents.managerId })
        .from(leadEvents)
        .where(eq(leadEvents.leadId, lead!.id)),
    ).toEqual([{ from: null, to: 'new', by: null }]);
  });

  it('gives the same lead again, without asking the supplier, however often the customer says «беру»', async () => {
    recheck = new FakeRecheck();
    const { conversation } = await shownOffers();
    const first = await take(conversation.id);

    const again = await take(conversation.id);

    expect(again).toMatchObject({ kind: 'exists', status: 'new', recheck: 'same', price: 1_000 });
    expect(again).toMatchObject({ leadId: (first as { leadId: string }).leadId });
    expect(recheck.asked).toHaveLength(1);
    expect(await leadsOf(conversation.id)).toHaveLength(1);
  });

  it('makes one lead of two calls at once', async () => {
    recheck = new FakeRecheck();
    const { conversation } = await shownOffers();

    const both = await Promise.all([take(conversation.id), take(conversation.id)]);

    const rows = await leadsOf(conversation.id);
    expect(rows).toHaveLength(1);
    expect(both.map((outcome) => outcome.kind).sort()).toEqual(['created', 'exists']);
    expect(both.map((outcome) => (outcome as { leadId: string }).leadId)).toEqual([
      rows[0]!.id,
      rows[0]!.id,
    ]);
    expect(
      await db.select().from(leadEvents).where(eq(leadEvents.leadId, rows[0]!.id)),
    ).toHaveLength(1);
  });

  it('makes no lead at a new price until the customer agrees to that price, then keeps both', async () => {
    recheck = new FakeRecheck();
    recheck.status = 'changed';
    recheck.newPrice = 1_100;
    const { conversation } = await shownOffers();

    const asked = await take(conversation.id);
    const wrongPrice = await take(conversation.id, '№1', '1 050 USD');
    const agreed = await take(conversation.id, 'T1', '1100 usd');

    const changed = {
      kind: 'price_changed',
      price: 1_000,
      currency: 'USD',
      newPrice: 1_100,
      newPriceKgs: 96_250,
    };
    expect(asked).toEqual(changed);
    expect(wrongPrice).toEqual(changed);
    expect(agreed).toMatchObject({ kind: 'created', recheck: 'changed', price: 1_100 });
    expect(await leadsOf(conversation.id)).toEqual([
      expect.objectContaining({
        priceAtSearch: 1_000,
        priceAtRecheck: 1_100,
        recheckStatus: 'changed',
      }),
    ]);
  });

  it('makes no lead of an offer that is gone', async () => {
    recheck = new FakeRecheck();
    recheck.status = 'unavailable';
    const { conversation } = await shownOffers();

    expect(await take(conversation.id)).toEqual({ kind: 'unavailable' });
    expect(await leadsOf(conversation.id)).toEqual([]);
  });

  it('makes a lead the supplier did not confirm, without a price of the recheck', async () => {
    recheck = new FakeRecheck();
    recheck.status = 'unconfirmed';
    const { conversation } = await shownOffers();

    const outcome = await take(conversation.id);

    expect(outcome).toMatchObject({ kind: 'created', recheck: 'unconfirmed', price: 1_000 });
    expect(await leadsOf(conversation.id)).toEqual([
      expect.objectContaining({ recheckStatus: 'unconfirmed', priceAtRecheck: null }),
    ]);
  });

  it('makes no lead when the supplier names the new price in another currency', async () => {
    recheck = new FakeRecheck();
    recheck.status = 'changed';
    recheck.newCurrency = 'EUR';
    const { conversation } = await shownOffers();

    expect(await take(conversation.id)).toEqual({ kind: 'other_currency' });
    expect(await leadsOf(conversation.id)).toEqual([]);
  });

  it('knows only the numbers shown to this conversation, and asks the supplier nothing else', async () => {
    recheck = new FakeRecheck();
    const { conversation } = await shownOffers();
    const stranger = await fixtures.conversation();

    expect(await take(stranger.id)).toEqual({ kind: 'unknown_offer' });
    expect(await take(conversation.id, '№7')).toEqual({ kind: 'unknown_offer' });
    expect(await take(conversation.id, 'Kompas Four')).toEqual({ kind: 'unknown_offer' });
    expect(recheck.asked).toEqual([]);
    expect(await leadsOf(stranger.id)).toEqual([]);
  });

  it('keeps no phone when the channel has none, and logs no name and no phone', async () => {
    recheck = new FakeRecheck();
    const { conversation, phone } = await shownOffers(1, 'lid');

    await take(conversation.id);

    expect((await leadsOf(conversation.id))[0]!.phone).toBeNull();
    expect(lines.map((line) => line.message)).toEqual(['lead created']);
    expect(JSON.stringify(lines)).not.toContain('Айгуль');
    expect(JSON.stringify(lines)).not.toContain(phone);
  });

  it('logs the lead with ids and codes only', async () => {
    recheck = new FakeRecheck();
    const { conversation, offerIds, phone } = await shownOffers();

    const outcome = await take(conversation.id);

    expect(lines).toEqual([
      {
        message: 'lead created',
        fields: {
          conversationId: conversation.id,
          leadId: (outcome as { leadId: string }).leadId,
          offerId: offerIds[0],
          recheck: 'same',
        },
      },
    ]);
    expect(JSON.stringify(lines)).not.toContain('Айгуль');
    expect(JSON.stringify(lines)).not.toContain(phone);
  });
});
