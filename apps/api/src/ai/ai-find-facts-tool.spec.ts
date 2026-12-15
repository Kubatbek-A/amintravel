import { settingDefinition, type SettingKey } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import type { StoredOffer } from '../search/search-store.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const SETTINGS = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const offer = (
  id: string,
  hotelName: string,
  room: string,
  index: number | null,
  rank = 1,
): ShownOffer =>
  ({
    id,
    searchId: 'search-1',
    rank,
    supplierId: `supplier-${hotelName}`,
    hotelExternalId: hotelName,
    hotelKey: null,
    hotelName,
    resortName: 'Абу-Даби',
    room,
    meal: 'BB',
    raw: {},
    adults: 2,
    childrenAges: [],
    createdAt: new Date('2026-12-09T10:00:00Z'),
    number: index ?? 0,
    index: index ?? 0,
    list: 1,
    current: index !== null,
  }) as unknown as ShownOffer;

const HILTON = offer(
  'o1',
  'Hilton Abu Dhabi Yas Island',
  'King Deluxe Room with Bay View & Yas Theme Park Access',
  1,
);
const CORNICHE = offer('o2', 'Corniche Garden Hotel', 'Deluxe', 2, 2);
const SAADIYAT = offer('o3', 'Saadiyat Pearl Resort', 'Superior', null, 3);
const ROTANA = offer('o4', 'Yas Rotana', 'Classic Room - Theme Park Access Included', null, 4);

const KOMPAS: HotelInfo = {
  status: 'found',
  description:
    'Отель на острове Яс. Гостям предоставляется по одному билету за каждую ночь в один из парков: SeaWorld, Ferrari World, Yas Waterworld или Warner Bros. World.',
  location: null,
  transfer: null,
  address: null,
  amenities: [],
  photos: [],
  fetchedAt: new Date('2026-12-01T00:00:00Z'),
  source: 'page',
  rooms: [],
  notes: null,
};

function toolsWith(
  options: {
    before?: number;
    asked?: string[];
    web?: { outcome: string; quotes: { text: string; url: string }[] };
    webAsked?: unknown[];
    current?: ShownOffer[];
    searched?: ShownOffer[];
  } = {},
) {
  const asked = options.asked ?? [];
  const hotels: Pick<HotelDetails, 'forOffer'> = {
    forOffer: (ref) =>
      Promise.resolve(ref.hotelExternalId === HILTON.hotelName ? KOMPAS : { status: 'none' }),
  };
  const current = options.current ?? [HILTON, CORNICHE];
  return new AiTools(
    {
      search: unused,
      searchOffers: () =>
        Promise.resolve(
          (options.searched ?? [HILTON, CORNICHE, SAADIYAT, ROTANA]) as StoredOffer[],
        ),
    },
    { options: unused },
    {
      number: unused,
      find: (_c, label) =>
        Promise.resolve(label === '№1' ? HILTON : label === '№2' ? CORNICHE : undefined),
      current: () => Promise.resolve(current),
      all: () => Promise.resolve(current),
    },
    SETTINGS,
    {
      create: unused,
      questionForManager: (_conversation, question) => {
        asked.push(question);
        return Promise.resolve({ before: options.before ?? 0 });
      },
    },
    { active: unused },
    undefined,
    hotels,
    undefined,
    undefined,
    {
      run: unused,
      askWeb: (job, question) => {
        options.webAsked?.push({ job, question });
        return Promise.resolve(options.web ?? { outcome: 'none', quotes: [] });
      },
    },
  );
}

const find = (tools: AiTools, input: Record<string, unknown>) =>
  tools.call(
    'find_facts',
    JSON.stringify({
      question: 'Есть ли бесплатный вход в парки?',
      keywords: ['бесплатный вход', 'free access', 'theme park', 'парк'],
      scope: 'offers',
      offers: null,
      list: null,
      hotel: null,
      ...input,
    }),
    CONTEXT,
  );

describe('the tool find_facts (stage 10, part 90)', () => {
  it('finds the words in the name of the room and in the description of Kompas, each with its source', async () => {
    const result = await find(toolsWith(), { offers: ['№1'] });

    expect(result.output).toMatchObject({ status: 'found', grounded: true });
    const [first] = result.output['results'] as Record<string, unknown>[];
    expect(first).toMatchObject({ offer: '№1', hotel: 'Hilton Abu Dhabi Yas Island' });
    expect(first!['fragments']).toEqual([
      {
        source: 'room',
        source_name: 'название номера у туроператора',
        as_of: '2026-12-09',
        text: 'King Deluxe Room with Bay View & Yas Theme Park Access',
      },
      {
        source: 'operator_description',
        source_name: 'описание отеля у туроператора',
        as_of: '2026-12-01',
        text: 'Гостям предоставляется по одному билету за каждую ночь в один из парков: SeaWorld, Ferrari World, Yas Waterworld или Warner Bros. World.',
      },
    ]);
    expect(String(result.output['message'])).toContain('клиенту не называй');
    expect(String(result.output['message'])).toContain(
      'условия отмены и оплаты из фрагментов не называй',
    );
  });

  it('nothing anywhere: the question goes to the manager by the code, the term told; the second open one hands over', async () => {
    const asked: string[] = [];
    const first = await find(toolsWith({ asked }), {
      offers: ['№2'],
      question: 'Когда обновляли номера?',
      keywords: ['ремонт', 'renovated'],
    });
    expect(first.output).toMatchObject({ status: 'none', grounded: false });
    expect(first.output['reply_promise']).toEqual(expect.any(String));
    expect(first.handoff).toBeUndefined();
    expect(asked).toEqual(['Когда обновляли номера?']);

    const second = await find(toolsWith({ before: 1 }), {
      offers: ['№2'],
      keywords: ['ремонт'],
    });
    expect(second.output).toMatchObject({ status: 'none', handed_over: true });
    expect(second.handoff).toMatchObject({ reason: 'asked', topic: 'cannot_help' });
  });

  it('asked again in the same pass in other words: no handoff, the open question is of this pass', async () => {
    const result = await toolsWith({ before: 1 }).call(
      'find_facts',
      JSON.stringify({
        question: 'Банкомат в отеле есть?',
        keywords: ['банкомат', 'ATM'],
        scope: 'offers',
        offers: ['№2'],
        list: null,
        hotel: null,
      }),
      { ...CONTEXT, questionsNoted: new Set(['Есть ли в отеле банкомат?']) },
    );
    expect(result.output).toMatchObject({ status: 'none', grounded: false });
    expect(result.output['handed_over']).toBeUndefined();
    expect(result.handoff).toBeUndefined();
  });

  it('the web after the suppliers and Booking.com, for one hotel only: its quotes, each with its address', async () => {
    const webAsked: unknown[] = [];
    const quote = {
      text: 'The hotel was fully renovated in 2023.',
      url: 'https://www.corniche.example/about',
    };
    const found = await find(toolsWith({ web: { outcome: 'found', quotes: [quote] }, webAsked }), {
      offers: ['№2'],
      question: 'Когда был ремонт?',
      keywords: ['ремонт', 'renovated'],
    });
    expect(webAsked).toEqual([
      {
        job: { supplierId: 'supplier-Corniche Garden Hotel', externalId: 'Corniche Garden Hotel' },
        question: 'Когда был ремонт?',
      },
    ]);
    expect(found.output).toMatchObject({ status: 'found', grounded: true });
    expect(found.output['results']).toEqual([
      {
        offer: '№2',
        hotel: 'Corniche Garden Hotel',
        fragments: [{ source: 'web', source_name: 'страница в интернете', ...quote }],
      },
    ]);
    // Found in the data of the supplier — the web is not asked; two hotels — neither.
    const before = webAsked.length;
    await find(toolsWith({ webAsked }), { offers: ['№1'] });
    await find(toolsWith({ webAsked }), { offers: ['№1', '№2'], keywords: ['ремонт'] });
    expect(webAsked).toHaveLength(before);
    const none = await find(toolsWith(), { offers: ['№2'], keywords: ['ремонт'] });
    expect(none.output).toMatchObject({ status: 'none' });
    expect(none.output['checked']).toContain('web');
  });

  it('last_search: the hotels of the last search that have the sign, with their numbers if shown', async () => {
    const result = await find(toolsWith(), {
      scope: 'last_search',
      keywords: ['theme park access', 'вход в парки'],
    });
    expect(result.output).toMatchObject({ status: 'found', hotels_checked: 4, hotels_matched: 2 });
    expect(result.output['hotels']).toMatchObject([
      { hotel: 'Hilton Abu Dhabi Yas Island', offer: '№1' },
      { hotel: 'Yas Rotana', offer: null },
    ]);

    const none = await find(toolsWith(), { scope: 'last_search', keywords: ['гольф'] });
    expect(none.output).toMatchObject({ status: 'no_hotels', hotels_checked: 4 });
    expect(none.handoff).toBeUndefined();
  });

  it('last_search: no hotel by a room the party does not sleep in (stage 10, part 92)', async () => {
    const family = (one: ShownOffer, placement: string) =>
      ({ ...one, childrenAges: [3, 6], raw: { placement } }) as ShownOffer;
    const result = await find(
      toolsWith({
        searched: [
          family(HILTON, '2+2(2-11,99)E-BED(2-11,99)NO E-BED'),
          family(CORNICHE, 'DBL'),
          family(SAADIYAT, 'DBL'),
          family(ROTANA, '2+2(2-11,99) No EXB'),
        ],
      }),
      { scope: 'last_search', keywords: ['theme park access', 'вход в парки'] },
    );
    expect(result.output).toMatchObject({ status: 'found', hotels_checked: 1, hotels_matched: 1 });
    expect(result.output['hotels']).toMatchObject([{ hotel: 'Hilton Abu Dhabi Yas Island' }]);
  });

  it('a hotel by its name: shown, else of the last search, else unknown', async () => {
    const shown = await find(toolsWith(), { scope: 'hotel', hotel: 'hilton abu dhabi' });
    expect(shown.output['results']).toMatchObject([{ offer: '№1' }]);
    const searched = await find(toolsWith(), {
      scope: 'hotel',
      hotel: 'Yas Rotana',
      keywords: ['theme park'],
    });
    expect(searched.output['results']).toMatchObject([{ offer: null, hotel: 'Yas Rotana' }]);
    const unknown = await find(toolsWith(), { scope: 'hotel', hotel: 'Atlantis' });
    expect(unknown.output).toMatchObject({ status: 'unknown_hotel' });
  });

  it('a hotel by its name in Cyrillic; two hotels that fit the name — the model asks which', async () => {
    const cyrillic = await find(toolsWith(), { scope: 'hotel', hotel: 'Хилтон' });
    expect(cyrillic.output['results']).toMatchObject([
      { offer: '№1', hotel: 'Hilton Abu Dhabi Yas Island' },
    ]);
    const rotana = offer('o5', 'Yas Island Rotana', 'Classic', 3, 3);
    const two = await find(toolsWith({ current: [HILTON, CORNICHE, rotana] }), {
      scope: 'hotel',
      hotel: 'Yas Island',
    });
    expect(two.output).toMatchObject({ status: 'ambiguous_hotel' });
    expect(two.output['hotels']).toEqual(
      expect.arrayContaining(['Yas Island Rotana', 'Hilton Abu Dhabi Yas Island']),
    );
  });

  it('comes after note_for_manager, before the excursion tours of part 97 (the cache of the prompt resets once each)', () => {
    const names = toolsWith().definitions.map((definition) => definition.name);
    // Stage 10, part 107: set_follow_up last.
    expect(names.slice(-6, -1)).toEqual([
      'note_for_manager',
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
  });
});
