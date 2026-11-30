import { type OfferContentsResponse, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { FinalPrice, OfferFinalPrice } from '../search/final-price.js';
import type { OfferCharges } from '../search/offer-charges.js';
import type { ChargesOffer, OfferContents } from '../search/offer-contents.js';
import type { AiLeadOutcome, AiLeadRequest } from './ai-leads.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { ROOMS_RAW_KEY } from './room-search.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const part = (adults: number, childrenAges: number[], price: number, offerId: string) => ({
  offerId,
  adults,
  childrenAges,
  room: 'STANDARD ROOM',
  meal: 'AI',
  price,
  currency: 'EUR',
  priceKgs: null,
});
/** Innvista Hotels Belek, 28.12, two rooms (the task of 30.11), shown as №1. */
const ROOMS = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f09',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x1',
  request: {},
  hotelExternalId: '31392',
  hotelName: 'INNVISTA HOTELS BELEK',
  resortExternalId: '44',
  resortName: 'Белек',
  rank: 1,
  stars: 5,
  category: '5*',
  room: 'STANDARD ROOM',
  meal: 'AI',
  checkIn: '2026-12-28',
  nights: 6,
  adults: 3,
  childrenAges: [9],
  price: 3_437.68,
  currency: 'EUR',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelKey: null,
  raw: {
    checkOut: '2027-01-03',
    [ROOMS_RAW_KEY]: [part(2, [], 1_865.66, 'room-1'), part(1, [9], 1_572.02, 'room-2')],
  },
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
} as ShownOffer;
const CHARGES: OfferCharges = {
  status: 'found',
  complete: true,
  tour: 3_437.68,
  currency: 'EUR',
  total: 3_787.68,
  required: [
    {
      name: 'TR: NEW YEAR GALA DINNER',
      date: '2026-12-31',
      amount: 350,
      currency: 'EUR',
      rooms: [200, 150],
      dinner: true,
    },
  ],
  otherCurrency: [],
  optional: [],
  dinner: 'required',
};
const NOT_ASKED: OfferContentsResponse = {
  status: 'off',
  items: null,
  there: null,
  back: null,
  extras: null,
};

function toolsWith(
  final?: FinalPrice,
  options: { read?: OfferCharges; stored?: OfferCharges } = {},
) {
  const priced: string[] = [];
  const leads: AiLeadRequest[] = [];
  const finalPrice: Pick<OfferFinalPrice, 'forOffer'> = {
    forOffer: (_offer, charges) =>
      Promise.resolve(
        final ?? {
          total: charges.total,
          currency: charges.currency,
          source: 'sum',
          reason: 'off',
          listTotal: charges.total,
        },
      ),
  };
  const contents: Pick<OfferContents, 'forOffer' | 'chargesFor'> = {
    forOffer: () => Promise.resolve(NOT_ASKED),
    chargesFor: (offers: readonly ChargesOffer[]) => {
      priced.push(...offers.map((offer) => offer.id));
      return Promise.resolve(new Map(offers.map((offer) => [offer.id, options.read ?? CHARGES])));
    },
  };
  const tools = new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      find: () =>
        Promise.resolve(
          options.stored === undefined
            ? ROOMS
            : { ...ROOMS, raw: { ...ROOMS.raw, aminCharges: options.stored } },
        ),
      current: unused,
    },
    settings,
    {
      create: (request: AiLeadRequest): Promise<AiLeadOutcome> => {
        leads.push(request);
        return Promise.resolve({
          kind: 'created',
          leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
          status: 'new',
          recheck: 'same',
          price: 3_437.68,
          currency: 'EUR',
          priceKgs: null,
          total: 3_787.68,
        });
      },
    },
    { active: () => Promise.resolve(new Map()) },
    undefined,
    undefined,
    { linkFor: () => Promise.resolve({ hotel: null, tour: null }) },
    undefined,
    undefined,
    undefined,
    undefined,
    contents,
    undefined,
    finalPrice,
  );
  return { tools, priced, leads };
}

describe('the required extras of every room in the details and the lead (stage 10, part 41)', () => {
  it('gives the details the total of the two rooms, 3 788 EUR, the dinner 350 EUR by room — not 200 of the first', async () => {
    const { tools, priced } = toolsWith();

    const result = await tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);

    expect(priced).toEqual([ROOMS.id]);
    expect(result.output).toMatchObject({
      price: '3 788 EUR',
      tour_price: '3 438 EUR',
      required_extras_status: 'found',
      required_extras: [
        { name: 'New Year Gala Dinner', price: '350 EUR', by_room: ['200 EUR', '150 EUR'] },
      ],
      new_year_dinner: 'required',
    });
    expect(result.output).not.toHaveProperty('paid_extras');
  });

  it('tells the new price of the draft of the supplier and why, when it is not the price of the list', async () => {
    const { tools } = toolsWith({
      total: 3_801.4,
      currency: 'EUR',
      source: 'calc',
      listTotal: 3_787.68,
    });

    const result = await tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);

    expect(result.output).toMatchObject({
      price: '3 801 EUR',
      final_price: 'supplier_draft',
      price_changed_by_supplier: {
        list_price: '3 788 EUR',
        price: '3 801 EUR',
      },
    });
  });

  it('says nothing new when the draft is the price of the list to a unit, and tells a price not drafted', async () => {
    const same = await toolsWith({
      total: 3_787.6,
      currency: 'EUR',
      source: 'calc',
      listTotal: 3_787.68,
    }).tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);
    expect(same.output).toMatchObject({ price: '3 788 EUR', final_price: 'supplier_draft' });
    expect(same.output).not.toHaveProperty('price_changed_by_supplier');

    const sum = await toolsWith().tools.call(
      'get_offer_details',
      '{"offer":"№1","list":null}',
      CONTEXT,
    );
    expect(sum.output).toMatchObject({ price: '3 788 EUR', final_price: 'search_and_extras' });
  });

  it('passes the extras to the lead and names the total of it', async () => {
    const { tools, leads } = toolsWith();

    const result = await tools.call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Садыкова',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      CONTEXT,
    );

    expect(leads[0]?.charges).toEqual(CHARGES);
    // The final price goes with it (stage 10, part 41): the note tells the manager of the draft.
    expect(leads[0]?.finalPrice).toMatchObject({ source: 'sum', reason: 'off' });
    expect(result.output).toMatchObject({
      status: 'created',
      price: '3 438 EUR',
      total: '3 788 EUR',
    });
  });

  it('does not let a worse read of the extras replace the complete total kept with the offer', async () => {
    const worse: OfferCharges = {
      ...CHARGES,
      status: 'unknown',
      complete: false,
      total: 3_437.68,
      required: [],
      dinner: 'unknown',
    };
    const { tools, leads } = toolsWith(undefined, { read: worse, stored: CHARGES });

    await tools.call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Садыкова',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      CONTEXT,
    );

    expect(leads[0]?.charges).toEqual(CHARGES);
    const details = await toolsWith(undefined, { read: worse, stored: CHARGES }).tools.call(
      'get_offer_details',
      '{"offer":"№1","list":null}',
      CONTEXT,
    );
    expect(details.output).toMatchObject({ price: '3 788 EUR', required_extras_status: 'found' });
  });
});
