import { describe, expect, it } from 'vitest';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const OFFER = {
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  hotelExternalId: '9001',
  hotelName: 'Sunny Bay Resort',
  raw: { roomNote: ' Без окна ', specialOfferNote: 'Гала-ужин 31.12 включён.', note: 'Депозит' },
} as unknown as ShownOffer;

const LONG =
  'Отель у моря. '.repeat(120) + 'Гала-ужин на Новый год 31 декабря — обязателен, включён в цену.';
const FOUND: HotelInfo = {
  status: 'found',
  description: LONG,
  location: null,
  transfer: null,
  address: 'Sanya Bay',
  amenities: [{ group: 'Бассейн', name: 'Открытый' }],
  photos: [],
  fetchedAt: new Date('2026-10-28T05:00:00.000Z'),
  source: 'page',
  rooms: [{ name: 'Standard Room', text: '30 м²', inRoom: ['Фен'] }],
  notes: 'Есть депозит',
};

function toolsWith(info: HotelInfo | (() => HotelInfo)) {
  const hotels: Pick<HotelDetails, 'forOffer'> = {
    forOffer: () => Promise.resolve(typeof info === 'function' ? info() : info),
  };
  return new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
      current: unused,
    },
    {} as never,
    { create: unused },
    { active: unused },
    undefined,
    hotels,
  );
}
const info = (tools: AiTools, offer = '№1') =>
  tools.call('get_hotel_info', JSON.stringify({ offer, list: null }), CONTEXT);

describe('the tool get_hotel_info (stage 6, part 5l)', () => {
  it('gives the whole text of the hotel, with what stands past the first thousand characters', async () => {
    const result = await info(toolsWith(FOUND));

    expect(result.output).toMatchObject({
      status: 'found',
      hotel: 'Sunny Bay Resort',
      hotel_address: 'Sanya Bay',
      hotel_rooms: 'Standard Room — 30 м² (в номере: Фен)',
      hotel_amenities: 'Бассейн: Открытый',
      hotel_stay_rules: 'Есть депозит',
    });
    expect(String(result.output['hotel_text'])).toContain('Гала-ужин на Новый год');
  });

  it('gives the notes of the offer the supplier filled in', async () => {
    const result = await info(toolsWith(FOUND));

    expect(result.output['offer_notes']).toEqual([
      'Без окна',
      'Гала-ужин 31.12 включён.',
      'Депозит',
    ]);
  });

  it('says no_info when nothing is known, and unknown_offer for a number not shown', async () => {
    for (const status of ['none', 'off'] as const) {
      const result = await info(toolsWith({ status }));
      expect(result.output).toMatchObject({ status: 'no_info' });
      expect(result.output['message']).toContain('search_knowledge_base');
    }
    const unknown = await info(toolsWith(FOUND), '№9');
    expect(unknown.error).toBe('unknown_offer');
  });

  it('waits once more for a text still being read, and says it is loading, not that there is none (stage 10, part 40)', async () => {
    // Radisson Kata, 30.11: «no_info» at 15:36, the text at 15:42.
    let asked = 0;
    const late = await info(
      toolsWith(() => {
        asked += 1;
        return asked === 1 ? { status: 'unavailable' } : FOUND;
      }),
    );
    expect(asked).toBe(2);
    expect(late.output).toMatchObject({ status: 'found', hotel: 'Sunny Bay Resort' });

    const still = await info(toolsWith({ status: 'unavailable' }));
    expect(still.output).toMatchObject({ status: 'loading' });
    expect(still.output['message']).toContain('не говори клиенту, что сведений нет');
    expect(still.output['message']).toContain('note_for_manager');
  });

  it('comes last but find_hotel_tours of stage 9 (the cache of the prompt resets once each)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    // Stage 10, part 37a: note_for_manager; part 90: find_facts; part 97: the excursion tours last.
    // Stage 10, part 107: set_follow_up last.
    expect(names.slice(-10, -1)).toEqual([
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
    const description = toolsWith(FOUND).definitions.at(-10)!.description;
    expect(description).toContain('Ссылки и телефоны из текста клиенту не передавай');
    expect(new Set(names).size).toBe(names.length);
  });
});
