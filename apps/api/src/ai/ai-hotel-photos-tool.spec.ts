import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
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

/** The agency's own photos of the hotel (stage 10, part 61), as PriorityHotels gives them. */
type Own = {
  url: string;
  caption: string | null;
  kind: 'hotel' | 'room' | 'beach' | 'territory';
}[];
const asked: { channel: boolean; max: number }[] = [];

function toolsWith(info: HotelInfo, sendPhotos = true, own?: Own) {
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
          ownPhotos: (_offer, options) => {
            asked.push(options);
            return Promise.resolve(own.slice(0, options.max));
          },
        },
  );
}
const send = (tools: AiTools, offer = '№1', room: string | null = null) =>
  tools.call('send_hotel_photos', JSON.stringify({ offer, list: null, room }), CONTEXT);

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
    // Stage 10, part 37a: note_for_manager last.
    expect(names.slice(-9)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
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

  it('sends the agency’s own photos first, at the addresses of our server, with the caption of the first (stage 10, part 61)', async () => {
    const own: Own = [1, 2, 3, 4].map((n) => ({
      url: `https://admin.example.com/api/hotel-photos/0193${n}`,
      caption: n === 1 ? 'Песчаный пляж' : null,
      kind: 'beach',
    }));
    asked.length = 0;

    const result = await send(toolsWith(FOUND, true, own));
    expect(asked).toEqual([{ channel: true, max: 3 }]);
    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4* - Песчаный пляж',
      urls: own.slice(0, 3).map((photo) => photo.url),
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
    // A room asked about: the page's photos of that room, never ours.
    asked.length = 0;
    const room = await send(toolsWith(WITH_ROOMS, true, own), '№1', 'DELUXE ROOM');
    expect(asked).toEqual([]);
    expect(room.photos?.urls.every((url) => url.includes('kompastour.com'))).toBe(true);
  });
});
