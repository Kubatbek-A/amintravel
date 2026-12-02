import { type OfferContentsResponse, type SettingKey, settingDefinition } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HotelLinkSearch } from '../hotels/hotel-link-search.js';
import { type HotelFacts, NO_FACTS } from '../hotels/hotel-facts.js';
import type { HotelLinks } from '../hotels/hotel-links.js';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import type { OfferContents } from '../search/offer-contents.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The facts of a hotel at Booking.com in the answers about it (stage 10, part 52): read now when
 * missing (the turn waits 10 s at most), given beside the supplier's text, the supplier's of the
 * same subject left out; a hotel of Crystal Bay without a page of the supplier — the facts alone.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const OFFER: ShownOffer = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '7001',
  hotelName: 'Andaman Beach Hotel Phuket',
  resortExternalId: '9',
  resortName: 'Пхукет',
  stars: 4,
  category: '4*',
  room: 'DELUXE',
  meal: 'BB',
  checkIn: '2026-12-20',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1500,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelKey: null,
  raw: { hotelAttributes: ['Family', '2-я береговая линия'] },
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
};
const KOMPAS: HotelInfo = {
  status: 'found',
  description: 'Отель на 2-й береговой линии. До пляжа 300 м. Рядом магазины.',
  location: 'Расстояние до моря: 2-я береговая линия; Пляж: Песчаный',
  transfer: 'До аэропорта 35 км.',
  address: 'Patong, Phuket',
  amenities: [{ group: 'Расстояние до моря', name: '300 м' }],
  photos: [],
  fetchedAt: new Date('2026-11-01T00:00:00Z'),
  source: 'page',
  rooms: [],
  notes: null,
};
const ANDAMAN: HotelFacts = {
  ...NO_FACTS,
  beach: '355 ft',
  airport: '22 mi',
  nearby: [{ place: 'Patong Boxing Stadium', distance: '1.7 mi' }],
  amenities: ['Free WiFi'],
};
const NOT_ASKED: OfferContentsResponse = {
  status: 'off',
  items: null,
  there: null,
  back: null,
  extras: null,
};
const JOB = { supplierId: OFFER.supplierId, externalId: OFFER.hotelExternalId };

/** The tools with the offer №1, the supplier's text, the facts kept and the read the test gives. */
function toolsWith(input: {
  info: HotelInfo;
  /** The facts kept before a read, and after it. */
  before?: HotelFacts;
  after?: HotelFacts;
  /** The read never ends. */
  hanging?: boolean;
}) {
  let read = false;
  const reads: unknown[] = [];
  const links: Pick<HotelLinks, 'linkFor' | 'pendingSearches' | 'factsFor' | 'factsToRead'> = {
    linkFor: () => Promise.resolve({ hotel: null, tour: null }),
    pendingSearches: () => Promise.resolve([]),
    factsToRead: () => Promise.resolve(input.after === undefined || read ? [] : [JOB]),
    factsFor: (offers) => {
      const facts = read ? input.after : input.before;
      return Promise.resolve(
        new Map(facts === undefined ? [] : offers.map((offer) => [offer.id, facts])),
      );
    },
  };
  const linkSearch: Pick<HotelLinkSearch, 'run' | 'readFacts'> = {
    run: unused,
    readFacts: (job, options) => {
      reads.push([job, options]);
      if (input.hanging === true) return new Promise(() => undefined);
      read = true;
      return Promise.resolve({ outcome: 'found' });
    },
  };
  const hotels: Pick<HotelDetails, 'forOffer'> = { forOffer: () => Promise.resolve(input.info) };
  const contents: Pick<OfferContents, 'forOffer'> = { forOffer: () => Promise.resolve(NOT_ASKED) };
  const tools = new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      current: unused,
      find: (_conversation, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    hotels,
    links,
    undefined,
    linkSearch,
    undefined,
    undefined,
    contents,
  );
  return { tools, reads };
}

const offerDetails = (tools: AiTools) =>
  tools.call('get_offer_details', JSON.stringify({ offer: '№1', list: null }), CONTEXT);
const hotelInfo = (tools: AiTools) =>
  tools.call('get_hotel_info', JSON.stringify({ offer: '№1', list: null }), CONTEXT);

describe('the facts of a hotel at Booking.com in the answers (stage 10, part 52)', () => {
  afterEach(() => vi.useRealTimers());

  it('get_offer_details: the facts of Booking.com read now, and the supplier’s of the same subject left out', async () => {
    const { tools, reads } = toolsWith({ info: KOMPAS, after: ANDAMAN });

    const result = await offerDetails(tools);

    expect(reads).toEqual([[JOB, undefined]]);
    expect(result.output).toMatchObject({
      status: 'found',
      beachfront: false,
      beach_distance: 'около 110 м',
      airport_distance: 'около 35 км',
      nearby: [{ place: 'Patong Boxing Stadium', distance: 'около 2,7 км' }],
      booking_facts: { amenities: ['Free WiFi'] },
      hotel_features: ['Family'],
      hotel_description: 'Рядом магазины.',
      hotel_location: 'Пляж: Песчаный',
      hotel_transfer: null,
      hotel_amenities: null,
    });
    expect(JSON.stringify(result.output)).not.toMatch(/лини|300 м|До аэропорта/u);
  });

  it('get_offer_details without facts: the supplier’s text as before, no fields of Booking.com', async () => {
    const { tools, reads } = toolsWith({ info: KOMPAS });

    const result = await offerDetails(tools);

    expect(reads).toEqual([]);
    expect(result.output).toMatchObject({
      hotel_features: ['Family', '2-я береговая линия'],
      hotel_description: 'Отель на 2-й береговой линии. До пляжа 300 м. Рядом магазины.',
      hotel_transfer: 'До аэропорта 35 км.',
    });
    for (const field of ['beachfront', 'beach_distance', 'nearby', 'booking_facts']) {
      expect([field, field in result.output]).toEqual([field, false]);
    }
  });

  it('waits 10 s at most for a read; late — the supplier’s text, the read goes on', async () => {
    vi.useFakeTimers();
    const { tools, reads } = toolsWith({ info: KOMPAS, after: ANDAMAN, hanging: true });
    let done = false;
    const pending = offerDetails(tools).then((result) => {
      done = true;
      return result;
    });

    await vi.advanceTimersByTimeAsync(9_900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    const result = await pending;
    expect(reads).toHaveLength(1);
    expect('beach_distance' in result.output).toBe(false);
    expect(result.output['hotel_transfer']).toBe('До аэропорта 35 км.');
  });

  it('get_hotel_info: the facts beside the supplier’s text; a hotel without a page of the supplier — the facts alone; neither — no_info', async () => {
    const both = await hotelInfo(toolsWith({ info: KOMPAS, before: ANDAMAN }).tools);
    expect(both.output).toMatchObject({
      status: 'found',
      hotel_text: 'Рядом магазины.',
      hotel_transfer: null,
      beach_distance: 'около 110 м',
      nearby: [{ place: 'Patong Boxing Stadium', distance: 'около 2,7 км' }],
    });

    // A hotel of Crystal Bay: no page of the supplier.
    const alone = await hotelInfo(toolsWith({ info: { status: 'none' }, after: ANDAMAN }).tools);
    expect(alone.output).toEqual({
      status: 'found',
      hotel: 'Andaman Beach Hotel Phuket',
      beachfront: false,
      beach_distance: 'около 110 м',
      airport_distance: 'около 35 км',
      nearby: [{ place: 'Patong Boxing Stadium', distance: 'около 2,7 км' }],
      booking_facts: { amenities: ['Free WiFi'] },
    });
    const none = await hotelInfo(toolsWith({ info: { status: 'none' } }).tools);
    expect(none.output['status']).toBe('no_info');
    const loading = await hotelInfo(
      toolsWith({ info: { status: 'unavailable' }, before: ANDAMAN }).tools,
    );
    expect(loading.output).toMatchObject({ status: 'loading', beach_distance: 'около 110 м' });

    const description = toolsWith({ info: KOMPAS }).tools.definitions.find(
      (definition) => definition.name === 'get_hotel_info',
    )!.description;
    expect(description).toContain('nearby — что рядом');
    expect(description).toContain('beachfront: true — отель на берегу');
    expect(description).toContain('сайт не называй');
  });
});
