import { aiModel, type SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { knowledgeAnswer } from '../../knowledge/knowledge-search.js';
import type { ContentsOffer, FlightsOffer } from '../../search/offer-contents.js';
import { lostDaysForAi } from '../flight-days.js';
import { addDays } from '../../search/search-plan.js';
import { SearchQueryError } from '../../search/search.service.js';
import { formatMoney } from '../ai-format.js';
import { airlineOf } from '../offer-list.js';
import type { ActivePrompts } from '../prompts-store.js';
import { ROOMS_RAW_KEY } from '../room-search.js';
import { scriptedUsage } from '../scripted-model-client.js';
import {
  changedPrice,
  EVAL_CHEAPER_BY,
  EVAL_HOTEL_DETAILS,
  EVAL_THAILAND_HOTELS,
  EVAL_TRIP_PRICE,
  EvalKnowledge,
  EvalRunLog,
  EvalWorld,
} from './eval-world.js';

const NOW = new Date('2026-10-14T06:00:00Z');
const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-02', to: '2026-11-08' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
  budget: { max: 1_500, currency: 'USD' },
};
const worldOf = (prompts: ActivePrompts = new Map()) =>
  new EvalWorld({ prompts, kgsRate: 87.5, now: () => NOW });

/** What a turn and its tools are given in a test dialogue instead of the database and suppliers. */
describe('the world of the test dialogues', () => {
  it('finds the made-up hotels by the request, cheapest first, and numbers them in the dialogue', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same');

    const found = await world.search(QUERY, { conversationId: dialogue.id, pageSize: 2 });

    expect(found).toMatchObject({ kind: 'results', partial: false, total: 3 });
    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.hotel, offer.price, offer.priceKgs])).toEqual([
      ['Olive Coast Hotel', 876, 76_650],
      ['Sea Breeze Resort', 1_234, 107_975],
    ]);
    // Made-up links (stage 6, part 5g): the hotel's of Booking.com, the tour's long, as at Kompas.
    expect(found.offers[0]!.hotelLink).toBe(
      'https://www.booking.com/hotel/tr/olive-coast-hotel.html',
    );
    expect(found.offers[0]!.tourLink).toContain('/tours/turkey/');
    const numbers = await world.number(
      dialogue.id,
      found.offers.map((offer) => offer.id),
    );
    expect([...numbers.values()]).toEqual([1, 2]);
    expect((await world.find(dialogue.id, '№2'))?.hotelName).toBe('Sea Breeze Resort');
    expect((await world.find(dialogue.id, '2', 1))?.hotelName).toBe('Sea Breeze Resort');
    // The old kind of a number (T2) means the same offer; a list never shown — nothing.
    expect((await world.find(dialogue.id, 't2'))?.hotelName).toBe('Sea Breeze Resort');
    expect(await world.find(dialogue.id, '№2', 2)).toBeUndefined();
    expect(await world.find(world.dialogue('found', 'same').id, '№2')).toBeUndefined();
  });

  it('sells the New Year cheaper on the 20th of December, with the return before it, than on the 27th (stage 9, part 3)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, { dates: 'new_year' });
    const december = { ...QUERY, budget: undefined, stars: [4, 5] };

    const wide = await world.search(
      { ...december, checkIn: { from: '2026-12-20', to: '2026-12-31' } },
      { conversationId: dialogue.id },
    );
    const eve = await world.search(
      { ...december, checkIn: { from: '2026-12-25', to: '2026-12-31' } },
      { conversationId: dialogue.id },
    );

    if (wide.kind !== 'results' || eve.kind !== 'results') throw new Error('no results');
    // One offer of a hotel: its cheapest of the window, as the AI's page has it.
    expect(wide.offers.map((offer) => offer.checkIn)).toEqual([
      '2026-12-20',
      '2026-12-20',
      '2026-12-20',
      '2026-12-20',
    ]);
    expect(eve.offers.map((offer) => offer.checkIn)).toEqual([
      '2026-12-27',
      '2026-12-27',
      '2026-12-27',
      '2026-12-27',
    ]);
    expect(eve.offers[0]!.price).toBeGreaterThan(wide.offers[0]!.price);
  });

  it('sells a search of an occasion on its first departure that holds it, none when it is missed (stage 10, part 16)', async () => {
    const world = worldOf();
    const march = {
      ...QUERY,
      budget: undefined,
      checkIn: { from: '2027-02-23', to: '2027-03-15' },
    };
    const occasion = { from: '2027-03-08', to: '2027-03-08' };

    const held = await world.search(march, {
      conversationId: world.dialogue('found', 'same').id,
      forAi: true,
      occasion,
    });
    const missed = await world.search(march, {
      conversationId: world.dialogue('found', 'same', undefined, { dates: 'occasion_missed' }).id,
      forAi: true,
      occasion,
    });

    if (held.kind !== 'results' || missed.kind !== 'results') throw new Error('no results');
    expect(new Set(held.offers.map((offer) => offer.checkIn))).toEqual(new Set(['2027-03-02']));
    expect(held).not.toHaveProperty('occasionMissed');
    expect(missed).toMatchObject({ occasionMissed: true });
    expect(missed).not.toHaveProperty('newYearMissed');
  });

  it('picks the AI’s list as the real search does, and says why each offer is in it (stage 9, part 3)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same');

    const found = await world.search(
      { ...QUERY, budget: undefined },
      { conversationId: dialogue.id, pageSize: 3, forAi: true },
    );

    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([
      ['Olive Coast Hotel', 'cheapest'],
      ['Sea Breeze Resort', 'more'],
      ['Lara Sun Club', 'more'],
    ]);
  });

  it('gives the variant of each hotel studied for a family in a dialogue of them (stage 9, part 6)', async () => {
    const world = worldOf();
    const choice = {
      why: ['child_bed' as const],
      childBed: 'yes' as const,
      familyRoom: null,
      minuses: [],
      cheaper: {
        room: 'Standard',
        placement: '2+1(0-9,99)NO E-BED',
        meal: 'AI',
        price: 1_163,
        currency: 'USD',
        priceKgs: null,
      },
      variants: 7,
    };
    const dialogue = world.dialogue('found', 'same', undefined, {
      choices: { 'Sea Breeze Resort': choice },
    });

    const found = await world.search(
      { ...QUERY, budget: undefined, stars: [4, 5], childrenAges: [5] },
      { conversationId: dialogue.id, pageSize: 8, forAi: true },
    );

    if (found.kind !== 'results') throw new Error('no results');
    const breeze = found.offers.find((offer) => offer.hotel === 'Sea Breeze Resort')!;
    expect(found.choices).toEqual({ [breeze.id]: choice });
  });

  it('gives the hotels the agency advises their places and notes in a dialogue of them (stage 10, part 1)', async () => {
    const world = worldOf();
    const note = 'турфирма советует в первую очередь; премиум';
    const dialogue = world.dialogue('found', 'same', undefined, {
      agencyHotels: { 'Blue Lagoon Beach': { mark: 'first', note } },
    });

    const found = await world.search(
      { ...QUERY, budget: undefined, stars: [4, 5] },
      { conversationId: dialogue.id, pageSize: 8, forAi: true },
    );

    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([
      ['Sea Breeze Resort', 'cheapest'],
      ['Lara Sun Club', 'cheapest'],
      ['Palm Garden Hotel', 'more'],
      ['Blue Lagoon Beach', 'agency_pick'],
    ]);
    expect(found.agencyNotes).toEqual({ [found.offers[3]!.id]: note });
    expect(await world.noteFor({ searchId: found.searchId, hotelName: 'Blue Lagoon Beach' })).toBe(
      note,
    );
    expect(
      await world.noteFor({ searchId: found.searchId, hotelName: 'Sea Breeze Resort' }),
    ).toBeNull();
  });

  it('finds the hotels of the agency’s own request in the AI’s search only, within the budget, with the cheapest offer beside a list of them (stage 10, part 2)', async () => {
    const world = worldOf();
    const dear = [
      {
        hotel: 'Golden Pine Belek',
        resort: 'Белек',
        stars: 5,
        room: 'Deluxe',
        meal: 'UAI',
        price: 2_529,
      },
      {
        hotel: 'Royal Cedar Belek',
        resort: 'Белек',
        stars: 5,
        room: 'Deluxe',
        meal: 'UAI',
        price: 2_866,
      },
    ];
    const note = 'турфирма советует в первую очередь; премиум';
    const dialogue = world.dialogue('found', 'same', undefined, {
      agencyOffers: dear,
      agencyHotels: Object.fromEntries(
        dear.map((hotel) => [hotel.hotel, { mark: 'first' as const, note }]),
      ),
    });
    const query = { ...QUERY, budget: undefined, stars: [4, 5] };

    const found = await world.search(query, {
      conversationId: dialogue.id,
      pageSize: 2,
      forAi: true,
    });

    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([
      ['Golden Pine Belek', 'agency_pick'],
      ['Royal Cedar Belek', 'agency_pick'],
    ]);
    expect(found.cheapestOther).toEqual({
      price: 1_234,
      currency: 'USD',
      priceKgs: 107_975,
      resort: 'Кемер',
    });
    const panel = await world.search(query, { conversationId: dialogue.id, pageSize: 8 });
    if (panel.kind !== 'results') throw new Error('no results');
    expect(panel.offers.map((offer) => offer.hotel)).not.toContain('Golden Pine Belek');
    const budget = await world.search(
      { ...query, budget: { max: 1_500, currency: 'USD' } },
      { conversationId: dialogue.id, pageSize: 2, forAi: true },
    );
    if (budget.kind !== 'results') throw new Error('no results');
    expect(budget.offers.map((offer) => offer.hotel)).toEqual([
      'Sea Breeze Resort',
      'Lara Sun Club',
    ]);
    expect(budget.cheapestOther).toBeUndefined();
  });

  it('sells Thailand from Almaty only in a dialogue of such routes, by any spelling (stage 9, part 3)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, {
      routes: { Таиланд: ['Алматы'] },
    });
    await world.build(dialogue.id, { historyMessages: 10 });
    const thailand = { ...QUERY, country: 'Тайланд', budget: undefined };

    expect(await world.search(thailand, { conversationId: dialogue.id })).toMatchObject({
      kind: 'unknown',
      field: 'country',
    });
    expect(await world.departuresTo('Тайланд')).toEqual(['Алматы']);
    const found = await world.search(
      { ...thailand, departure: 'Алматы' },
      { conversationId: dialogue.id },
    );
    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.length).toBeGreaterThan(0);
    expect(found.offers.every((offer) => offer.resort === 'Пхукет')).toBe(true);
    // Stage 10, part 32a: the live names of the tours of Phuket, of an airline each.
    expect(EVAL_THAILAND_HOTELS.map((hotel) => airlineOf(hotel.tour))).toEqual([
      'Air Astana',
      'Sunday Airlines',
    ]);
    // Another dialogue: every city of the world.
    await world.build(world.dialogue('found', 'same').id, { historyMessages: 10 });
    expect(await world.departuresTo('Турция')).toEqual(['Алматы', 'Бишкек', 'Ош']);
  });

  it('sells the hotels of Abu Dhabi in a dialogue of routes of the Emirates, one on request (stage 10, part 17)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, {
      routes: { ОАЭ: ['Бишкек'] },
    });
    await world.build(dialogue.id, { historyMessages: 10 });

    const found = await world.search(
      { ...QUERY, country: 'ОАЭ', resorts: ['Абу-Даби'], budget: undefined },
      { conversationId: dialogue.id },
    );
    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.resort, offer.hotelAvailability])).toEqual([
      ['Абу-Даби', 'request'],
      ['Абу-Даби', 'yes'],
    ]);
    expect(await world.countriesOfPlace('Абу-Даби')).toEqual(['ОАЭ']);
  });

  it('gives the other rooms of a hotel shown as a list of their own, dearer by the sums of the script (stage 6, part 5e)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same');
    const found = await world.search(QUERY, { conversationId: dialogue.id, pageSize: 2 });
    if (found.kind !== 'results') throw new Error('no results');
    await world.number(
      dialogue.id,
      found.offers.map((offer) => offer.id),
    );

    const variants = await world.variantsOf(found.offers[0]!.id, { conversationId: dialogue.id });

    expect(variants.kind).toBe('found');
    if (variants.kind !== 'found') return;
    expect(variants.total).toBe(3);
    expect(variants.searchId).not.toBe(found.searchId);
    expect(variants.departure).toBe('Бишкек');
    expect(variants.offers[1]!.hotelLink).toBe(
      'https://www.booking.com/hotel/tr/olive-coast-hotel.html',
    );
    expect(variants.offers.map((offer) => [offer.hotel, offer.room, offer.price])).toEqual([
      ['Olive Coast Hotel', 'Standard', 876],
      ['Olive Coast Hotel', 'Sea view', 1_197],
      ['Olive Coast Hotel', 'Family suite', 1_520],
    ]);
    expect(new Set(variants.offers.map((offer) => offer.id)).size).toBe(3);
    // A list of its own: its numbers go on, its places start at №1, and it is the current one.
    const numbers = await world.number(
      dialogue.id,
      variants.offers.map((offer) => offer.id),
    );
    expect(variants.offers.map((offer) => numbers.get(offer.id))).toEqual([3, 4, 5]);
    expect((await world.find(dialogue.id, '№2'))?.room).toBe('Sea view');
    expect((await world.find(dialogue.id, '№2', 1))?.hotelName).toBe('Sea Breeze Resort');
    expect(await world.variantsOf('no-such-offer', { conversationId: dialogue.id })).toEqual({
      kind: 'unknown_offer',
    });
    const failing = world.dialogue('all_failed', 'same');
    expect(await world.variantsOf(found.offers[0]!.id, { conversationId: failing.id })).toEqual({
      kind: 'failed',
      error: 'timeout',
    });
  });

  it('answers as the real search does to a date gone, a name it does not know, failed suppliers', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('all_failed', 'same');
    const search = (query: SearchQuery) => world.search(query, { conversationId: dialogue.id });

    await expect(
      search({ ...QUERY, checkIn: { from: '2026-10-13', to: '2026-10-20' } }),
    ).rejects.toBeInstanceOf(SearchQueryError);
    expect(await search({ ...QUERY, country: 'Түркия' })).toEqual({
      kind: 'unknown',
      field: 'country',
      values: ['Түркия'],
      options: ['Вьетнам', 'Египет', 'Китай', 'ОАЭ', 'Таиланд', 'Турция', 'Шри-Ланка'],
    });
    expect(await search(QUERY)).toMatchObject({
      kind: 'results',
      total: 0,
      suppliers: [{ outcome: 'failed' }],
    });
  });

  it('rechecks a lead as the dialogue says: a new price, then the lead once the customer takes it', async () => {
    const world = worldOf();
    const shownTo = async (recheck: 'changed' | 'unavailable') => {
      const dialogue = world.dialogue('found', recheck);
      const found = await world.search(QUERY, { conversationId: dialogue.id });
      if (found.kind !== 'results') throw new Error('no results');
      await world.number(
        dialogue.id,
        found.offers.map((offer) => offer.id),
      );
      return (offer: string, acceptedPrice: string | null) =>
        world.create({ conversationId: dialogue.id, offer, customerName: 'Асель', acceptedPrice });
    };
    const ask = await shownTo('changed');
    const newPrice = changedPrice(876);

    expect(await ask('№9', null)).toEqual({ kind: 'unknown_offer' });
    expect(await ask('№1', null)).toEqual({
      kind: 'price_changed',
      price: 876,
      currency: 'USD',
      newPrice,
      newPriceKgs: newPrice * 87.5,
    });
    const created = await ask('№1', formatMoney(newPrice, 'USD'));
    expect(created).toMatchObject({ kind: 'created', recheck: 'changed', price: newPrice });
    expect(await ask('1', null)).toMatchObject({
      kind: 'exists',
      leadId: (created as { leadId: string }).leadId,
    });
    expect(await (await shownTo('unavailable'))('№1', null)).toEqual({ kind: 'unavailable' });
  });

  it('takes the consent to the price of a room or to the sum of rooms alike, not to the old price', async () => {
    const world = worldOf();
    const room = {
      offerId: 'x',
      adults: 2,
      childrenAges: [],
      room: 'S',
      meal: 'AI',
      price: 1,
      currency: 'USD',
      priceKgs: null,
    };
    const run = async (accepted: (sum: number, one: number) => number) => {
      const dialogue = world.dialogue('found', 'changed');
      const found = await world.search(QUERY, { conversationId: dialogue.id });
      if (found.kind !== 'results') throw new Error('no results');
      // The raw of a stored offer is shared by its copies: the rooms alike are put into it.
      const stored = (await world.searchOffers(found.searchId, 1))[0];
      if (stored === undefined) throw new Error('no offer');
      Object.assign(stored.raw as object, { [ROOMS_RAW_KEY]: [room, room] });
      await world.number(
        dialogue.id,
        found.offers.map((one) => one.id),
      );
      const offer = dialogue.find('№1');
      if (offer === undefined) throw new Error('no offer');
      const sum = changedPrice(offer.price);
      const ask = (price: number) =>
        world.create({
          conversationId: dialogue.id,
          offer: '№1',
          customerName: 'Асель',
          acceptedPrice: formatMoney(price, 'USD'),
        });
      expect(await ask(offer.price / 2)).toMatchObject({ kind: 'price_changed', rooms: 2 });
      return ask(accepted(sum, sum / 2));
    };
    expect(await run((_sum, one) => one)).toMatchObject({ kind: 'created' });
    expect(await run((sum) => sum)).toMatchObject({ kind: 'created' });
  });

  it('keeps the passes in memory and counts what they cost', async () => {
    const runs = new EvalRunLog();
    const id = await runs.start();

    await runs.addResponse(
      id,
      aiModel('gpt-6-luna')!,
      scriptedUsage(2_000, 100, { cached: 1_000 }),
    );
    await runs.addToolCall({
      aiRunId: id,
      step: 1,
      name: 'search_tours',
      input: {},
      output: {},
      durationMs: 5,
    });

    expect(runs.spentUsd).toBeCloseTo((1_000 * 0.1 + 1_000 * 0.01 + 100 * 0.5) / 1e6, 10);
    expect(await runs.spentSince()).toBe(runs.spentUsd);
    expect(runs.runs.get(id)).toMatchObject({
      steps: 1,
      usage: { inputTokens: 2_000, cacheReadTokens: 1_000, outputTokens: 100 },
      calls: [{ name: 'search_tours' }],
    });
  });

  it('builds the context of a turn as the worker does, from the messages in memory', async () => {
    const world = worldOf(new Map([['service.greeting', { version: 1, content: 'Приветствие' }]]));
    const dialogue = world.dialogue('found', 'same');
    dialogue.write('Здравствуйте');

    const first = await world.build(dialogue.id, { historyMessages: 40 });
    expect(first).toMatchObject({ firstReply: true, language: 'ru' });
    expect(first?.input.at(-1)?.content).toContain('Приветствие');

    dialogue.answer('Здравствуйте! Куда хотите поехать?');
    dialogue.write(null, 'audio');
    const second = await world.build(dialogue.id, { historyMessages: 40 });
    expect(second?.firstReply).toBe(false);
    expect(second?.input.slice(0, -1)).toEqual([
      { role: 'user', content: 'Здравствуйте' },
      { role: 'assistant', content: 'Здравствуйте! Куда хотите поехать?' },
      { role: 'user', content: '[голосовое сообщение]' },
    ]);
    expect(await world.build('no-such-dialogue', { historyMessages: 40 })).toBeUndefined();
  });

  it('reads a voice message by its ready transcript and a photo by its ready description', async () => {
    const world = worldOf();
    const voice = world.dialogue('found', 'same');
    voice.write(null, 'audio', { voice: 'Саламатсызбы, Түркияга тур керек.' });

    const heard = await world.build(voice.id, { historyMessages: 40 });
    expect(heard?.input.slice(0, -1)).toEqual([
      {
        role: 'user',
        content: '[голосовое сообщение, расшифровка] Саламатсызбы, Түркияга тур керек.',
      },
    ]);
    // The language of the turn is read from the transcript too.
    expect(heard?.language).toBe('ky');

    const photo = world.dialogue('found', 'same');
    photo.write('Вот такой тур нашла, найдёте похожий?', 'image', {
      photo: 'Снимок экрана: Турция, 7 ночей, цена 1 150 USD.',
    });
    photo.write(null, 'image');
    const seen = await world.build(photo.id, { historyMessages: 40 });
    expect(seen?.input.slice(0, -1)).toEqual([
      {
        role: 'user',
        content:
          '[фото, описание] Снимок экрана: Турция, 7 ночей, цена 1 150 USD.\n[подпись клиента] Вот такой тур нашла, найдёте похожий?',
      },
      { role: 'user', content: '[фото]' },
    ]);
    expect(seen?.language).toBe('ru');
  });

  it('finds the articles of its knowledge base by the beginnings of words, in Russian and Kyrgyz, and none of another topic', async () => {
    const knowledge = new EvalKnowledge();

    const visa = await knowledge.find('виза Турция документы');
    expect(visa.method).toBe('text');
    expect(visa.articles.map((article) => article.id)).toEqual(['eval-article-visa']);
    // More words of an article first: payment (оплата, офис, адрес) before the visa (паспорт).
    const both = await knowledge.find('оплата офис адрес паспорт');
    expect(both.articles.map((article) => article.id)).toEqual([
      'eval-article-payment',
      'eval-article-visa',
    ]);
    expect(knowledgeAnswer(await knowledge.find('Төлөм кантип жасалат?'))).toMatchObject({
      status: 'found',
      articles: [{ title: 'Оплата, бронирование и офис' }],
    });
    expect(knowledgeAnswer(await knowledge.find('экскурсии Турция услуги'))).toMatchObject({
      status: 'not_found',
      articles: [],
    });
  });

  it('describes every hotel the same: a price and a promise in the description, the supplier’s marks among the features', async () => {
    const hotel = await EVAL_HOTEL_DETAILS.forOffer(
      { supplierId: 'eval', hotelExternalId: 'eval-hotel-1' },
      4_000,
    );

    if (hotel.status !== 'found') throw new Error('no hotel');
    expect(hotel.description).toContain('95 USD');
    expect(hotel.description).toContain('без штрафа');
    expect(hotel.location).toContain('200 м');
    expect(hotel.address).toBe('Kumköy Mah., Side, Antalya');
    expect(hotel.amenities.map((amenity) => amenity.name)).toEqual(
      expect.arrayContaining(['Гарантия', 'Рекомендуем', 'Открытый бассейн']),
    );
  });
});

/** The hotel the customer names in a test dialogue (stage 9, part 1). */
describe('the hotel the customer names, in the world of the test dialogues', () => {
  const PLAIN = { ...QUERY, budget: undefined };
  /** The dialogue's turn runs (build), then the finder and the search of the hotel. */
  const named = async (
    hotelSupply: 'found' | 'other_dates' | 'none' | 'several' | 'unknown',
    name = 'Wyndham',
  ) => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, { hotelSupply });
    await world.build(dialogue.id, { historyMessages: 10 });
    const hotels = await world.hotelFinder.find(name);
    const search = (windows?: { from: string; to: string }[]) =>
      world.search(PLAIN, {
        conversationId: dialogue.id,
        hotel: {
          key: hotels[0]!.key,
          at: hotels[0]!.at,
          ...(windows === undefined ? {} : { windows }),
        },
      });
    return { world, dialogue, hotels, search };
  };
  const NEAR = [
    { from: '2026-11-09', to: '2026-12-09' },
    { from: '2026-10-15', to: '2026-11-01' },
  ];

  it('finds the hotel named, a hotel of the dialogues by its name, with its offers on the customer’s dates', async () => {
    const { hotels, search } = await named('found');
    const { hotels: known } = await named('found', 'Sea Breeze');

    expect(hotels).toMatchObject([{ name: 'Wyndham Resort', country: 'Турция', exact: true }]);
    expect(known).toMatchObject([{ name: 'Sea Breeze Resort', resort: 'Кемер', stars: '4*' }]);
    const found = await search();
    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.hotel, offer.checkIn, offer.price])).toEqual([
      ['Wyndham Resort', '2026-11-02', 1_377],
      ['Wyndham Resort', '2026-11-05', 1_318],
      ['Wyndham Resort', '2026-11-08', 1_442],
    ]);
    expect(await search(NEAR)).toMatchObject({ total: 0 });
  });

  it('has the hotel only on the nearest dates, or not at all, as the dialogue says', async () => {
    const other = await named('other_dates');
    const none = await named('none');

    expect(await other.search()).toMatchObject({ total: 0 });
    const near = await other.search(NEAR);
    if (near.kind !== 'results') throw new Error('no results');
    expect(near.offers.map((offer) => offer.checkIn)).toEqual([
      '2026-10-15',
      '2026-11-11',
      '2026-11-15',
    ]);
    expect(await none.search()).toMatchObject({ total: 0 });
    expect(await none.search(NEAR)).toMatchObject({ total: 0 });
  });

  it('gives two hotels of the name, or none, as the dialogue says', async () => {
    expect((await named('several')).hotels.map((hotel) => hotel.name)).toEqual([
      'Wyndham Beach Resort',
      'Wyndham Premium Belek',
    ]);
    expect((await named('unknown', 'Солнечный Берег')).hotels).toEqual([]);
  });

  it('builds the turn of a dialogue of Instagram with the prompt of Instagram', async () => {
    const world = worldOf(
      new Map([
        ['system.channel.whatsapp', { version: 1, content: 'Канал — WhatsApp.' }],
        ['system.channel.instagram', { version: 1, content: 'Канал — Instagram Direct.' }],
      ]),
    );
    const dialogue = world.dialogue('found', 'same', undefined, { channel: 'instagram' });
    dialogue.write('Здравствуйте');

    const context = await world.build(dialogue.id, { historyMessages: 10 });

    expect(context!.instructions).toContain('Канал — Instagram Direct.');
    expect(context!.instructions).not.toContain('Канал — WhatsApp.');
  });
});

describe('the directions and the dates of the test dialogues (stage 9, part 1)', () => {
  it('sells packages on a block of seats from Bishkek, Hainan from Almaty, Turkey by regular flights', async () => {
    const options = await worldOf().destinations.forWindow({
      from: '2026-12-01',
      to: '2026-12-31',
      departure: 'Бишкек',
    });

    const countries = options.map((option) => option.country);
    expect(countries.slice(0, 4).sort()).toEqual(['Вьетнам', 'Египет', 'ОАЭ', 'Таиланд']);
    const china = options.find((option) => option.country === 'Китай')!;
    expect(china.departures.map((one) => [one.departure, one.blockDates.length > 0])).toEqual([
      ['Бишкек', false],
      ['Алматы', true],
    ]);
    expect(china.departures[0]!.otherDates).toEqual(['2026-12-31']);
    const turkey = options.find((option) => option.country === 'Турция')!;
    expect(turkey.departures[0]!.blockDates).toEqual([]);
  });

  it('gives the prices of the dates of a month, the 12th the cheapest', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same');
    const found = await world.search(
      { ...QUERY, budget: undefined, checkIn: { from: '2027-05-01', to: '2027-05-31' } },
      { conversationId: dialogue.id },
    );
    if (found.kind !== 'results') throw new Error('no results');

    const prices = await world.datePrices(found.searchId);

    const cheapest = [...prices].sort((one, other) => one.price - other.price)[0];
    expect(cheapest?.checkIn).toBe('2027-05-12');
    expect(prices.length).toBeGreaterThan(5);
  });
});

describe('what the offers of a test dialogue are made of (stage 9, part 5)', () => {
  /** The first offer of a search of `dialogue`, as OfferContents is given it. */
  async function firstOffer(world: EvalWorld, conversationId: string): Promise<ContentsOffer> {
    await world.build(conversationId, { historyMessages: 10 });
    const found = await world.search(QUERY, { conversationId, pageSize: 1 });
    if (found.kind !== 'results') throw new Error('no results');
    return {
      id: found.offers[0]!.id,
      supplierId: 'eval',
      externalOfferId: '0x01',
      currency: 'USD',
      fxRate: 87.5,
      request: {},
      raw: {},
    };
  }

  it('gives a block tour its flights there and back, an excursion and two extras to pay for', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, { contents: 'block' });

    const contents = await world.contents.forOffer(await firstOffer(world, dialogue.id), 1_000);

    expect(contents.status).toBe('found');
    expect(contents.items?.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'flight',
    ]);
    expect(contents.there?.[0]).toMatchObject({
      date: '2026-11-02',
      number: 'EV 7311',
      departure: { town: 'Бишкек', time: '04:15' },
      arrival: { town: 'Анталия', time: '07:30' },
      arrivalDayShift: 0,
    });
    expect(contents.back?.[0]).toMatchObject({
      date: '2026-11-09',
      number: 'EV 7312',
      departure: { time: '21:25' },
      arrival: { time: '00:40' },
      arrivalDayShift: 1,
    });
    expect(contents.extras?.map((extra) => [extra.price, extra.currency, extra.priceKgs])).toEqual([
      [63, 'USD', 5_512.5],
      [95, 'USD', 8_312.5],
    ]);
  });

  it('gives a scheduled flight its package and the flight back only, and asks nothing in a dialogue of neither', async () => {
    const world = worldOf();
    const gds = world.dialogue('found', 'same', undefined, { contents: 'gds' });

    const contents = await world.contents.forOffer(await firstOffer(world, gds.id), 1_000);

    // Mixed, as the live Bangkok tour of Kompas: the stand-in there, a real flight back.
    expect(contents).toMatchObject({ status: 'found', there: null, extras: null });
    expect(contents.back?.[0]?.number).toBe('EV 7312');
    expect(contents.items?.[0]?.name).toBe('GDS TUDA -> GDS OBRATNO, ECONOM');
    const plain = world.dialogue('found', 'same');
    expect(await world.contents.forOffer(await firstOffer(world, plain.id), 1_000)).toEqual({
      status: 'off',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
  });

  it('gives a dialogue of flights to choose from two flights there and no flight there (stage 9, part 5b)', async () => {
    const world = worldOf();
    const choice = world.dialogue('found', 'same', undefined, { contents: 'choice' });

    const contents = await world.contents.forOffer(await firstOffer(world, choice.id), 1_000);

    expect(contents).toMatchObject({ status: 'found', there: null, extras: null });
    expect(
      contents.thereOptions?.map((leg) => [leg.number, leg.airline, leg.departure.time]),
    ).toEqual([
      ['EV 7311', 'Eval Air', '04:15'],
      ['EJ 2207', 'Eval Jet', '22:40'],
    ]);
    expect(contents.back?.[0]?.number).toBe('EV 7312');
  });
});

describe('the flights of Hainan in a test dialogue (stage 10, part 6)', () => {
  const HAINAN_QUERY: SearchQuery = {
    departure: 'Бишкек',
    country: 'Китай',
    resorts: [],
    checkIn: { from: '2026-11-02', to: '2026-11-08' },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  };

  it('sells Hainan from Bishkek landing at 23:55 and back at 08:00, from Almaty by day, the flights of a list for every offer', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, {
      contents: 'late',
      routes: { Китай: ['Бишкек', 'Алматы'] },
    });
    await world.build(dialogue.id, { historyMessages: 10 });
    const fromBishkek = await world.search(HAINAN_QUERY, { conversationId: dialogue.id });
    const fromAlmaty = await world.search(
      { ...HAINAN_QUERY, departure: 'Алматы' },
      { conversationId: dialogue.id },
    );
    if (fromBishkek.kind !== 'results' || fromAlmaty.kind !== 'results') {
      throw new Error('no results');
    }
    const listOf = (
      offers: readonly { id: string; checkIn: string; nights: number }[],
    ): FlightsOffer[] =>
      offers.map((offer) => ({
        id: offer.id,
        supplierId: 'eval',
        externalOfferId: '0x01',
        currency: 'USD',
        fxRate: null,
        request: {},
        raw: {},
        checkIn: offer.checkIn,
        nights: offer.nights,
      }));

    const late = await world.contents.listFlights(listOf(fromBishkek.offers), 1_000, { ask: true });
    const day = await world.contents.listFlights(listOf(fromAlmaty.offers), 1_000, { ask: true });

    expect(fromBishkek.offers.map((offer) => offer.hotel)).toEqual([
      'Yalong Pearl Hotel',
      'Sanya Coral Bay Resort',
      'Haitang Garden Resort',
    ]);
    expect(late?.offerIds).toEqual(fromBishkek.offers.map((offer) => offer.id));
    expect(lostDaysForAi(late!.flights, late!)).toBe(
      'Прилёт туда в 23:55 — первый день отдыха теряется. Вылет обратно в 08:00 — последний тоже. Дней отдыха на месте: 6 из 8 дней поездки.',
    );
    expect(day?.flights.there?.[0]?.arrival.time).toBe('14:30');
    expect(lostDaysForAi(day!.flights, day!)).toBeNull();
    const plain = world.dialogue('found', 'same');
    await world.build(plain.id, { historyMessages: 10 });
    expect(
      await world.contents.listFlights(listOf(fromBishkek.offers), 1_000, { ask: true }),
    ).toBeUndefined();
  });
});

describe('why a search of the test dialogues found nothing (stage 10, part 9)', () => {
  it('tells the full flight and the nearest date of the emptyFrom city only, nothing is found from it', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, {
      emptyFrom: { city: 'Бишкек', full: true },
    });
    await world.build(dialogue.id, { historyMessages: 10 });
    const query = { ...QUERY, budget: undefined };

    expect(await world.emptyLook(query)).toEqual({
      noSeats: [query.checkIn.from],
      nearest: [
        {
          checkIn: addDays(query.checkIn.to, 7),
          nights: query.nights.from,
          price: 1_187,
          currency: 'USD',
          priceKgs: null,
        },
      ],
    });
    expect(await world.emptyLook({ ...query, departure: 'Алматы' })).toEqual({
      noSeats: [],
      nearest: [],
    });
    const found = await world.search(query, { conversationId: dialogue.id });
    if (found.kind !== 'results') throw new Error('no results');
    expect(found.total).toBe(0);
  });
});

describe('the near dates of the test dialogues (stage 10, part 15)', () => {
  const on = (day: string): SearchQuery => ({
    ...QUERY,
    budget: undefined,
    checkIn: { from: day, to: day },
  });

  it('sells the tours of tripNights only: nothing of other nights, the departures of those nights near', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, { tripNights: 7 });
    await world.build(dialogue.id, { historyMessages: 10 });
    const five = { ...on('2026-11-05'), nights: { from: 5, to: 5 } };

    const none = await world.search(five, { conversationId: dialogue.id });
    const seven = await world.search(on('2026-11-05'), { conversationId: dialogue.id });
    const near = await world.nearDates(five, [], { days: 3, nights: { from: 3, to: 14 } });

    expect(none.kind === 'results' && none.total).toBe(0);
    expect(seven.kind === 'results' && seven.offers[0]?.nights).toBe(7);
    expect(near?.rows.map((one) => [one.checkIn, one.nights, one.price])).toEqual([
      ['2026-11-05', 7, EVAL_TRIP_PRICE],
      ['2026-11-07', 7, EVAL_TRIP_PRICE + 78],
      ['2026-11-09', 7, EVAL_TRIP_PRICE + 169],
    ]);
    expect(await world.nearDates(five, [], { days: 3, nights: { from: 5, to: 5 } })).toEqual({
      rows: [],
      requests: 0,
    });
  });

  it('has a near date cheaper of a date named exactly when the dialogue says so, none for a window', async () => {
    const world = worldOf();
    const cheaper = world.dialogue('found', 'same', undefined, { nearCheaper: true });
    await world.build(cheaper.id, { historyMessages: 10 });
    const found = await world.search(on('2026-11-05'), { conversationId: cheaper.id });
    if (found.kind !== 'results') throw new Error('no results');
    const base = Math.min(...found.offers.map((offer) => offer.price));
    const ask = { days: 3, nights: { from: 7, to: 7 } };

    expect((await world.nearDates(on('2026-11-05'), [], ask))?.rows.at(-1)).toMatchObject({
      checkIn: '2026-11-08',
      price: base - EVAL_CHEAPER_BY,
    });
    expect(await world.nearDates(QUERY, [], ask)).toBeUndefined();
  });

  it('lists the three levels of price without a budget, as the real search (stage 10, part 19)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, { hotels: 'many' });
    const query = { ...QUERY, budget: undefined, stars: [] };
    const options = { conversationId: dialogue.id, pageSize: 5, forAi: true };

    const levelled = await world.search(query, { ...options, levels: true });
    const before = await world.search(query, options);
    const budgeted = await world.search(
      { ...query, budget: { max: 5_000, currency: 'USD' } },
      { ...options, levels: true },
    );

    if (levelled.kind !== 'results' || before.kind !== 'results' || budgeted.kind !== 'results') {
      throw new Error('no results');
    }
    const levels = levelled.offers.map((offer) => levelled.priceLevels?.[offer.id]);
    expect(levels).toHaveLength(5);
    expect(new Set(levels)).toEqual(new Set(['budget', 'middle', 'upper']));
    expect(before.priceLevels).toBeUndefined();
    expect(budgeted.priceLevels).toBeUndefined();
  });
});
