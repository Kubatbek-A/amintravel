import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { KeptPhotos } from '../priority-hotels/hotel-photo-pick.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const OFFER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '9001',
  hotelName: 'Sunny Bay Resort',
  resortExternalId: '50',
  resortName: 'Хайнань',
  stars: 4,
  category: '4*',
  room: 'STD',
  meal: 'BB',
  checkIn: '2026-12-01',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1200,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: null,
  createdAt: new Date('2026-10-28T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
} as ShownOffer;

const FOUND: HotelInfo = {
  status: 'found',
  description: 'У моря.',
  location: null,
  transfer: null,
  address: null,
  amenities: [],
  photos: [1, 2, 3, 4, 5].map((n) => ({
    url: `https://kompastour.com/useruploads/hotels/h${n}.jpg`,
  })),
  fetchedAt: new Date('2026-10-28T05:00:00.000Z'),
  source: 'page',
  rooms: [],
  notes: null,
};

const waits: (number | undefined)[] = [];

/**
 * The photos kept of the hotel (stage 10, part 61: the agency's own; part 71: Booking.com), as
 * PriorityHotels gives them; an array — the general ones alone.
 */
type Own = KeptPhotos['general'];
const asked: { channel: boolean }[] = [];

function toolsWith(info: HotelInfo, sendPhotos = true, own?: Own | KeptPhotos) {
  const settings = {
    get: (key: SettingKey) =>
      Promise.resolve(key === 'hotels.sendPhotos' ? sendPhotos : settingDefinition(key).default),
  } as never;
  const hotels: Pick<HotelDetails, 'forOffer'> = {
    forOffer: (_hotel, wait) => {
      waits.push(wait);
      return Promise.resolve(info);
    },
  };
  return new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
      current: unused,
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    hotels,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    own === undefined
      ? undefined
      : {
          noteFor: () => Promise.resolve(null),
          keptPhotos: (_offer, options) => {
            asked.push(options);
            return Promise.resolve(Array.isArray(own) ? { general: own, rooms: [] } : own);
          },
        },
  );
}
const send = (tools: AiTools, offer = '№1', room: string | null = null, show?: string) =>
  tools.call(
    'send_hotel_photos',
    JSON.stringify({ offer, list: null, room, ...(show === undefined ? {} : { show }) }),
    CONTEXT,
  );

describe('the tool send_hotel_photos (stage 6, part 5c)', () => {
  it('queues up to three photos of the hotel after the reply, with the hotel as the caption', async () => {
    const result = await send(toolsWith(FOUND));

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'queued', photos: 3 });
    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4*',
      urls: [
        'https://kompastour.com/useruploads/hotels/h1.jpg',
        'https://kompastour.com/useruploads/hotels/h2.jpg',
        'https://kompastour.com/useruploads/hotels/h3.jpg',
      ],
    });
    expect(JSON.stringify(result.output)).not.toContain('useruploads');
  });

  it('sends no photos in a pass that sends a new list, and tells the model to send them when asked after it (stage 10, part 55)', async () => {
    const before = waits.length;
    const result = await toolsWith(FOUND).call(
      'send_hotel_photos',
      JSON.stringify({ offer: '№1', list: null, room: null }),
      { ...CONTEXT, listInTurn: true },
    );

    expect(result.output).toMatchObject({ status: 'with_list' });
    expect(String(result.output['message'])).toContain('когда клиент попросит после подборки');
    expect(result.photos).toBeUndefined();
    // The hotel is not even read.
    expect(waits).toHaveLength(before);
  });

  it('gives the links instead while the sending is switched off, and says when there are no photos', async () => {
    const links = await send(toolsWith(FOUND, false));
    expect(links.output).toMatchObject({
      status: 'links',
      photos: FOUND.status === 'found' ? FOUND.photos.slice(0, 3).map((p) => p.url) : [],
    });
    expect(links.photos).toBeUndefined();

    const none = await send(toolsWith({ status: 'none' }));
    expect(none.output).toMatchObject({ status: 'none' });
    // The link of the hotel is in the customer's list already (stage 9, part 7; part 6b, ru-70).
    expect(String(none.output['message'])).toContain(
      'Ссылка на отель, если она есть, уже стоит в списке клиента',
    );
    expect(String(none.output['message'])).not.toContain('Предложи клиенту ссылку');
    // No promise of photos (stage 10, part 61; task 12, item 4).
    expect(String(none.output['message'])).toContain('Прислать фото позже не обещай');
    expect(none.photos).toBeUndefined();

    const unknown = await send(toolsWith(FOUND), '№9');
    expect(unknown.error).toBe('unknown_offer');
  });

  it('comes after handoff_to_human, before get_hotel_variants (the cache of the prompt reset once each)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    // Stage 10, part 37a: note_for_manager; part 90: find_facts; part 97: the excursion tours last.
    // Stage 10, part 107: set_follow_up last.
    expect(names.slice(-14, -1)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
  });
});

describe('the photos of a room (stage 6, part 5l; the owner: «фотографии номера надо именно номера отправлять»)', () => {
  const WITH_ROOMS: HotelInfo = {
    ...FOUND,
    rooms: [
      {
        name: 'Deluxe Room',
        inRoom: [],
        photos: [1, 2, 3, 4].map((n) => `https://kompastour.com/useruploads/hotels_room/r${n}.jpg`),
      },
      { name: 'Family Suite', inRoom: [] },
    ],
  };

  it('sends the photos of that room, named in the caption, not of the hotel', async () => {
    const result = await send(toolsWith(WITH_ROOMS), '№1', 'DELUXE ROOM');

    expect(result.output).toMatchObject({ status: 'queued', photos: 3 });
    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4* - Deluxe Room',
      urls: [1, 2, 3].map((n) => `https://kompastour.com/useruploads/hotels_room/r${n}.jpg`),
    });
  });

  it('sends nothing for a room without photos: it tells the model so, with the rooms that have them', async () => {
    const result = await send(toolsWith(WITH_ROOMS), '№1', 'Family Suite');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'no_room_photos',
      room: 'Family Suite',
      rooms_with_photos: ['Deluxe Room'],
    });
    expect(result.output['message']).toContain('другие фото вместо них не отправляй');
  });

  it('tells the model of a room without photos of a hotel without photos: hotel_photos false (stage 10, part 25)', async () => {
    const result = await send(toolsWith({ ...WITH_ROOMS, photos: [] }), '№1', 'Family Suite');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'no_room_photos', hotel_photos: false });
    expect(String(result.output['message'])).not.toContain('предложи фото отеля');
    const withPhotos = await send(toolsWith(WITH_ROOMS), '№1', 'Family Suite');
    expect(withPhotos.output).toMatchObject({ hotel_photos: true });
  });

  it('tells the model of a room of a hotel nothing is known of: no photos of the room, none of the hotel (stage 10, part 25)', async () => {
    const result = await send(toolsWith({ status: 'none' }), '№1', 'Superior room (TWIN) / DBL');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'none', room: 'Superior room (TWIN) / DBL' });
    expect(String(result.output['message'])).toContain('Фото нет ни этого номера, ни отеля');
    expect(String(result.output['message'])).toContain(
      'Ссылка на отель, если она есть, уже стоит в списке клиента',
    );
    // Facts only: how to say it is the prompt's (the owner, 2026-11-23).
    expect(String(result.output['message'])).not.toContain('скажи');
    const hotel = await send(toolsWith({ status: 'none' }));
    expect(hotel.output).not.toHaveProperty('room');
    const description = toolsWith(FOUND).definitions.find(
      (one) => one.name === 'send_hotel_photos',
    )!.description;
    expect(description).toContain('none — фото нет ни отеля, ни номера');
    // Stage 10, part 39 (the dialogue of 30.11: «Фото этого отеля нет» unasked); part 42 — the
    // photos are sent only when asked, so the reply always tells there are none.
    expect(AI_RULES).toContain('none — фото нет ни отеля, ни номера: скажи об этом одной строкой;');
  });

  it('sends nothing for a room the page does not name either', async () => {
    const result = await send(toolsWith(WITH_ROOMS), '№1', 'Honeymoon Pavilion');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'no_room_photos' });
  });

  it('sends the photos of the hotel as before without a room', async () => {
    const result = await send(toolsWith(WITH_ROOMS));

    expect(result.photos?.urls[0]).toBe('https://kompastour.com/useruploads/hotels/h1.jpg');
  });

  it('waits for the page longer for the photos of a room than for those of the hotel', async () => {
    waits.length = 0;

    await send(toolsWith(WITH_ROOMS), '№1', 'DELUXE ROOM');
    await send(toolsWith(WITH_ROOMS));

    expect(waits).toEqual([10_000, 4_000]);
  });

  it('sends the photos kept first, at the addresses of our server (stage 10, parts 61 and 71)', async () => {
    const own: Own = [1, 2, 3, 4].map((n) => ({
      url: `https://admin.example.com/api/hotel-photos/0193${n}`,
      caption: n === 1 ? 'Песчаный пляж' : null,
      kind: 'beach',
    }));
    asked.length = 0;

    const result = await send(toolsWith(FOUND, true, own));
    expect(asked).toEqual([{ channel: true }]);
    // Part 71: photos of several kinds, the hotel alone in the caption; part 93: what each shows
    // under it — the caption kept, else the kind.
    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4*',
      urls: own.slice(0, 3).map((photo) => photo.url),
      captions: [
        'Sunny Bay Resort 4* - Песчаный пляж',
        'Sunny Bay Resort 4* - Пляж',
        'Sunny Bay Resort 4* - Пляж',
      ],
    });
    // A hotel the supplier says nothing of: the own photos all the same.
    expect((await send(toolsWith({ status: 'none' }, true, own))).output).toMatchObject({
      status: 'queued',
      photos: 3,
    });
    // None of ours: the page's, as before.
    expect((await send(toolsWith(FOUND, true, []))).photos?.urls[0]).toBe(
      'https://kompastour.com/useruploads/hotels/h1.jpg',
    );
    // A room asked about no type of room kept matches: the page's photos of that room, never the
    // general ones kept.
    const room = await send(toolsWith(WITH_ROOMS, true, own), '№1', 'DELUXE ROOM');
    expect(room.photos?.urls.every((url) => url.includes('kompastour.com'))).toBe(true);
  });
});

describe('the photos of Booking.com by what the customer asks (stage 10, part 71; task 12, items 22–24)', () => {
  const at = (name: string) => `https://admin.example.com/api/hotel-photos/${name}`;
  const KEPT: KeptPhotos = {
    general: [
      { url: at('hotel-1'), caption: 'Отель', kind: 'hotel' },
      { url: at('hotel-2'), caption: 'Отель', kind: 'hotel' },
      { url: at('beach-1'), caption: 'Пляж', kind: 'beach' },
      { url: at('food-1'), caption: 'Ресторан', kind: 'food' },
    ],
    rooms: [
      {
        name: 'Стандартный двухместный номер с 1 кроватью',
        typeName: 'Двухместный с 1 кроватью',
        description: null,
        adults: 2,
        children: 1,
        guests: 3,
        beds: [[{ kind: 'LARGE_DOUBLE_BED', count: 1 }]],
        extraBeds: 0,
        photos: [1, 2, 3, 4].map((n) => ({ url: at(`std-${n}`), caption: 'std' })),
      },
      {
        name: 'Семейный номер',
        typeName: 'Семейный',
        description: null,
        adults: 4,
        children: 2,
        guests: 4,
        beds: [[{ kind: 'SOFA_BED', count: 1 }]],
        extraBeds: 0,
        photos: [1, 2].map((n) => ({ url: at(`family-${n}`), caption: 'family' })),
      },
    ],
  };

  it('shows the hotel: the facade, the room of the tour, the beach; nothing is asked of the page', async () => {
    waits.length = 0;
    const result = await send(toolsWith(FOUND, true, KEPT));

    expect(result.output).toMatchObject({ status: 'queued', photos: 3 });
    // Stage 10, part 93 (the owner's dialogue of 2026-12-10: a photo of the room under «Фото
    // отеля»): the room of the tour under its name, the beach under its kind.
    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4*',
      urls: [at('hotel-1'), at('std-1'), at('beach-1')],
      captions: [
        'Sunny Bay Resort 4*',
        'Sunny Bay Resort 4* - Номер: Стандартный двухместный номер с 1 кроватью',
        'Sunny Bay Resort 4* - Пляж',
      ],
    });
    expect(waits).toEqual([]);
    // No address of Booking.com goes anywhere.
    expect(JSON.stringify(result)).not.toContain('bstatic');
  });

  it('shows the room of the tour by its match (show: room, no name), its name in the caption', async () => {
    const result = await send(toolsWith(FOUND, true, KEPT), '№1', null, 'room');

    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4* - Стандартный двухместный номер с 1 кроватью',
      urls: [1, 2, 3].map((n) => at(`std-${n}`)),
    });
    expect(result.output).toMatchObject({
      status: 'queued',
      room: 'Стандартный двухместный номер с 1 кроватью',
    });
    // The old call with the room named does the same.
    expect((await send(toolsWith(FOUND, true, KEPT), '№1', 'STD')).photos?.urls[0]).toBe(
      at('std-1'),
    );
  });

  it('sends no room of another for a room of the tour not matched: no_room_photos and the example of the party', async () => {
    const result = await send(toolsWith(FOUND, true, KEPT), '№1', 'Superior Sea View', 'room');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'no_room_photos',
      room: 'Superior Sea View',
      hotel_photos: true,
      example_show: 'room_2',
    });
    expect(String(result.output['message'])).toContain('другие фото вместо них не отправляй');
    expect(String(result.output['message'])).toContain('пример, а не номер тура');
    // The page at Kompas names the room: its photos (the source after ours).
    const page: HotelInfo = {
      ...FOUND,
      rooms: [
        { name: 'Superior Sea View Room', inRoom: [], photos: [`https://kompastour.com/r.jpg`] },
      ],
    };
    expect(
      (await send(toolsWith(page, true, KEPT), '№1', 'Superior Sea View', 'room')).photos,
    ).toEqual({
      caption: 'Sunny Bay Resort 4* - Superior Sea View Room',
      urls: ['https://kompastour.com/r.jpg'],
    });
    // Nothing known of the hotel at Kompas, nothing kept of its rooms: as before, none.
    const none = await send(
      toolsWith({ status: 'none' }, true, { general: [], rooms: [] }),
      '№1',
      'Superior',
      'room',
    );
    expect(none.output).toMatchObject({ status: 'none', room: 'Superior' });
  });

  it('shows the photos of a kind, and says there are none of a kind not kept — no other photo instead', async () => {
    const food = await send(toolsWith(FOUND, true, KEPT), '№1', null, 'food');
    expect(food.photos).toEqual({
      caption: 'Sunny Bay Resort 4* - Ресторан',
      urls: [at('food-1')],
    });

    const kids = await send(toolsWith(FOUND, true, KEPT), '№1', null, 'kids');
    expect(kids.photos).toBeUndefined();
    expect(kids.output).toMatchObject({ status: 'none', show: 'kids' });
    expect(String(kids.output['message'])).toContain('Таких фото этого отеля нет');
    expect(String(kids.output['message'])).toContain('Прислать фото позже не обещай');
    // No photos kept at all: the page's photos are no beach either.
    const beach = await send(toolsWith(FOUND), '№1', null, 'beach');
    expect(beach.photos).toBeUndefined();
    expect(beach.output).toMatchObject({ status: 'none' });
  });

  it('shows an example of a category, told as an example; the room of the tour when it is of it', async () => {
    const triple = await send(toolsWith(FOUND, true, KEPT), '№1', null, 'room_3');
    expect(triple.photos).toEqual({
      caption: 'Sunny Bay Resort 4* - пример номера на троих: Семейный номер',
      urls: [at('family-1'), at('family-2')],
    });
    expect(triple.output).toMatchObject({
      status: 'queued',
      example: true,
      room: 'Семейный номер',
    });
    expect(String(triple.output['message'])).toContain('пример номера такой вместимости');

    // With children: the room of the tour (2 + 1) is of it.
    const kids = await send(toolsWith(FOUND, true, KEPT), '№1', null, 'room_kids');
    expect(kids.output).toMatchObject({ example: false, tour_room: true });
    expect(kids.photos?.caption).toBe(
      'Sunny Bay Resort 4* - Стандартный двухместный номер с 1 кроватью',
    );

    const connecting = await send(toolsWith(FOUND, true, KEPT), '№1', null, 'room_connecting');
    expect(connecting.output).toMatchObject({ status: 'none', show: 'room_connecting' });
  });

  it('gives our addresses as links while the sending is off', async () => {
    const result = await send(toolsWith(FOUND, false, KEPT), '№1', null, 'beach');
    expect(result.output).toMatchObject({ status: 'links', photos: [at('beach-1')] });
    expect(result.photos).toBeUndefined();
  });

  it('tells an example of a category as one in the links too while the sending is off (the final review of part 71)', async () => {
    const triple = await send(toolsWith(FOUND, false, KEPT), '№1', null, 'room_3');
    expect(triple.photos).toBeUndefined();
    expect(triple.output).toMatchObject({ status: 'links', example: true, room: 'Семейный номер' });
    expect(String(triple.output['message'])).toContain('пример номера такой вместимости');
  });
});
