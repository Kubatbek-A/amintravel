import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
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

function toolsWith(info: HotelInfo, sendPhotos = true) {
  const settings = {
    get: (key: SettingKey) =>
      Promise.resolve(key === 'hotels.sendPhotos' ? sendPhotos : settingDefinition(key).default),
  } as never;
  const hotels: Pick<HotelDetails, 'forOffer'> = { forOffer: () => Promise.resolve(info) };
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
  );
}
const send = (tools: AiTools, offer = '№1') =>
  tools.call('send_hotel_photos', JSON.stringify({ offer, list: null }), CONTEXT);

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

  it('gives the links instead while the sending is switched off, and says when there are no photos', async () => {
    const links = await send(toolsWith(FOUND, false));
    expect(links.output).toMatchObject({
      status: 'links',
      photos: FOUND.status === 'found' ? FOUND.photos.slice(0, 3).map((p) => p.url) : [],
    });
    expect(links.photos).toBeUndefined();

    const none = await send(toolsWith({ status: 'none' }));
    expect(none.output).toMatchObject({ status: 'none' });
    expect(none.photos).toBeUndefined();

    const unknown = await send(toolsWith(FOUND), '№9');
    expect(unknown.error).toBe('unknown_offer');
  });

  it('comes after handoff_to_human, before get_hotel_variants (the cache of the prompt reset once each)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    expect(names.slice(-4)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
    ]);
  });
});
