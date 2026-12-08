import { describe, expect, it } from 'vitest';
import type { ListFacts } from '../search/offer-contents.js';
import { offerCharges } from '../search/offer-charges.js';
import type { StoredOffer } from '../search/search-store.js';
import { OfferClientText, OffersDifferError, withoutNumber } from './offer-client-text.js';
import { DEFAULT_LIST_TEXTS, offerListText } from './offer-list.js';

/*
 * «Скопировать шаблон» and «Скопировать подборку» of the «Поиск туров» page (stage 10, part 58): the
 * text is the bot's list of the same variants (`offerListText`, kind `hotels`), one variant without
 * «№1»; the variants of different parties make no one text.
 */

const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';

const stored = (id: string, fields: Partial<StoredOffer> = {}): StoredOffer => ({
  id,
  searchId: SEARCH_ID,
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '20851',
  hotelName: 'Cuu Long Hotel Phu Quoc',
  resortExternalId: '2677',
  resortName: 'Фукуок',
  stars: 3,
  category: '3*',
  room: 'TWIN BUILDING ROOM - BLOCK',
  meal: 'BB',
  checkIn: '2026-12-08',
  nights: 9,
  adults: 2,
  childrenAges: [],
  price: 1275.8,
  currency: 'USD',
  priceKgs: 111_632.5,
  fxRate: 87.5,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'VN: Фукуок из Алматы (BLOCK: Scat)', placement: 'DBL', checkOut: '2026-12-17' },
  hotelKey: null,
  createdAt: new Date('2026-12-07T05:00:00Z'),
  ...fields,
});

function service(
  offers: readonly StoredOffer[],
  facts: ListFacts = { groups: [], items: new Map() },
  links: ReadonlyMap<string, string | null> = new Map(),
) {
  return new OfferClientText(
    {
      offersByIds: (ids) => Promise.resolve(offers.filter((offer) => ids.includes(offer.id))),
      findSearch: () =>
        Promise.resolve({
          query: {
            departure: 'Алматы',
            country: 'Вьетнам',
            resorts: [],
            checkIn: { from: '2026-12-08', to: '2026-12-10' },
            nights: { from: 9, to: 9 },
            adults: 2,
            childrenAges: [],
            meals: [],
            stars: [],
          },
        } as never),
    },
    { listFacts: () => Promise.resolve(facts) },
    {
      linksFor: (list) =>
        Promise.resolve(
          new Map(
            list.map((offer) => [offer.id, { hotel: links.get(offer.id) ?? null, tour: null }]),
          ),
        ),
    },
    { get: () => Promise.resolve(undefined as never) },
  );
}

/** The list of the bot of the same offers, as the turn writes it. */
const botList = (
  offers: readonly StoredOffer[],
  extra: Partial<Parameters<typeof offerListText>[0]> = {},
) =>
  offerListText({
    kind: 'hotels',
    offers: offers.map((offer, at) => ({ ...offer, index: at + 1 })),
    links: new Map(),
    place: 'Фукуок',
    departure: 'Алматы',
    texts: DEFAULT_LIST_TEXTS,
    ...extra,
  });

describe('the text of variants for the customer (stage 10, part 58)', () => {
  it('is the list of the bot of the variant, without its number «№1»', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01');
    const text = await service([one]).text([one.id]);

    const bot = botList([one]);
    expect(bot).toContain('№1 Cuu Long Hotel Phu Quoc');
    expect(text).toBe(bot.replace('№1 ', ''));
    expect(text).not.toContain('№1');
    expect(text).toContain('Фукуок');
    expect(text).toContain('из Алматы');
    // Nothing of the supplier's own: neither its name nor the special offer.
    expect(text).not.toMatch(/kompas|СПО/iu);
  });

  it('writes the total with a required extra, as the list of the bot does', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02');
    const charges = offerCharges({
      price: one.price,
      currency: 'USD',
      rooms: [[{ name: 'Гала-ужин', price: 120, currency: 'USD', required: true }]],
      items: null,
      overNewYear: false,
    });
    const text = await service([one], {
      groups: [],
      items: new Map(),
      charges: new Map([[one.id, charges]]),
    }).text([one.id]);

    expect(text).toBe(withoutNumber(botList([one], { charges: { [one.id]: charges } })));
    // The price is the total: not the text of the tour's own price.
    expect(text).not.toBe(withoutNumber(botList([one])));
  });

  it('writes the party with children as the bot writes it', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f03', { childrenAges: [5] });
    const text = await service([one]).text([one.id]);

    expect(text).toBe(withoutNumber(botList([one])));
    expect(text).toMatch(/1 ребёнок \(5 лет\)/u);
  });

  it('writes the link of the hotel when there is one, and no line without it', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f04');
    const link = 'https://www.booking.com/hotel/vn/cuu-long.html';
    const withLink = await service([one], undefined, new Map([[one.id, link]])).text([one.id]);
    const without = await service([one]).text([one.id]);

    expect(withLink).toContain('booking.com/hotel/vn/cuu-long');
    expect(without).not.toContain('https://');
    expect(withLink?.split('\n').length).toBe((without?.split('\n').length ?? 0) + 1);
  });

  it('numbers several variants by their price, under one head', async () => {
    const dear = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f05', {
      hotelName: 'TTC Lotus',
      price: 1909,
      priceKgs: 167_037.5,
    });
    const cheap = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f06');
    const text = (await service([dear, cheap]).text([dear.id, cheap.id])) ?? '';

    expect(text).toBe(botList([cheap, dear]));
    expect(text.indexOf('№1 Cuu Long')).toBeGreaterThan(0);
    expect(text.indexOf('№2 TTC Lotus')).toBeGreaterThan(text.indexOf('№1 Cuu Long'));
  });

  it('refuses the variants of different parties: they are copied apart', async () => {
    const two = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f07');
    const family = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f08', { childrenAges: [5] });

    await expect(service([two, family]).text([two.id, family.id])).rejects.toBeInstanceOf(
      OffersDifferError,
    );
  });

  it('answers nothing of an offer that is not there', async () => {
    await expect(service([]).text(['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f09'])).resolves.toBe(
      undefined,
    );
  });
});

describe('the blocks of the hotels alone (stage 10, part 73)', () => {
  it('is the block of the hotel of the variant of the list of the bot: no head, no number, no link', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11');
    const link = 'https://www.booking.com/hotel/vn/cuu-long.html';
    const text = (await service([one], undefined, new Map([[one.id, link]])).text([one.id], true))!;

    expect(text).toBe(botList([one], { hotelsOnly: true }));
    expect(text.split('\n')).toHaveLength(3);
    expect(text.startsWith('Cuu Long Hotel Phu Quoc 3* (Фукуок)\n')).toBe(true);
    expect(text).not.toMatch(/№|booking\.com|Алматы|💰/u);
  });

  it('writes the blocks of several variants by their totals, a blank line between', async () => {
    const dear = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f12', {
      hotelName: 'TTC Lotus',
      price: 1909,
      priceKgs: 167_037.5,
    });
    const cheap = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f13');
    const text = (await service([dear, cheap]).text([dear.id, cheap.id], true))!;

    expect(text).toBe(botList([cheap, dear], { hotelsOnly: true }));
    expect(text.split('\n\n')).toHaveLength(2);
    expect(text.indexOf('TTC Lotus')).toBeGreaterThan(text.indexOf('Cuu Long'));
  });

  it('writes the blocks of saved tours whose search is gone', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f14');

    await expect(service([]).textOf([one], undefined, true)).resolves.toBe(
      botList([one], { hotelsOnly: true, place: null, departure: null }),
    );
  });
});
