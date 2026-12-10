import { randomUUID } from 'node:crypto';
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
import type { AiSearchResults, CandidateOffer, SearchOptions } from '../search/search.service.js';
import { AiTools, CANDIDATE_LABELS, type ToolContext } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The model chooses the list from the candidates of the code (stage 9, part 7): search_tours gives
 * them under letters, choose_offers takes a choice that keeps the rules, the code's list otherwise.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b02';

/** Hotel 1 … Hotel 10 by price; Hotel 6 flies at night, Hotel 10 has no window, Hotel 2 is confirmed at once. */
const offerOf = (at: number): CandidateOffer => ({
  id: randomUUID(),
  searchId: SEARCH_ID,
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: `0x${at}`,
  request: {},
  hotelExternalId: String(100 + at),
  hotelName: `Hotel ${at + 1}`,
  resortExternalId: '1',
  resortName: 'Кемер',
  stars: 4,
  category: '4*',
  room: at === 9 ? 'Standard no window' : 'Standard',
  meal: 'AI',
  checkIn: '2026-12-03',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1_000 + at * 50,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: at === 1 ? true : null,
  raw: { placement: 'DBL', departureTimes: [at === 5 ? '02:30' : '10:15'] },
  hotelKey: null,
  createdAt: new Date('2026-11-18T05:00:00.000Z'),
  hotelLink: `https://www.booking.com/hotel/tr/hotel-${at + 1}.html`,
});
const OFFERS = Array.from({ length: 10 }, (_, at) => offerOf(at));
const id = (hotel: number) => OFFERS[hotel - 1]!.id;

/** The results of a search with ten candidates; the code's list — the four cheapest. */
const resultsWith = (
  offers: readonly CandidateOffer[],
  list: readonly string[],
): AiSearchResults => ({
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: '2026-11-18T05:00:00.000Z',
  suppliers: [],
  total: offers.length,
  offers: list.map((one) => {
    const offer = offers.find((candidate) => candidate.id === one)!;
    return toOfferSummary(offer, offer.hotelLink, null);
  }),
  picks: Object.fromEntries(offers.map((offer, at) => [offer.id, at === 0 ? 'cheapest' : 'more'])),
  candidates: {
    offers: [...offers],
    list: [...list],
    required: { [offers[0]!.id]: 'cheapest' },
    putBack: offers.length > 9 ? { [offers[9]!.id]: 'no_window' } : {},
  },
});
const RESULTS = resultsWith(OFFERS, [id(1), id(2), id(3), id(4)]);

/** The conversation's lists in memory: the offers numbered last are the current list. */
class Shown {
  readonly numbered: string[][] = [];
  readonly #offers = new Map<string, StoredOffer>();
  #current: string[] = [];

  add(offers: readonly StoredOffer[]): void {
    for (const offer of offers) this.#offers.set(offer.id, offer);
  }

  number = (_conversation: string, ids: readonly string[]): Promise<Map<string, number>> => {
    this.numbered.push([...ids]);
    this.#current = [...ids];
    return Promise.resolve(new Map(ids.map((one, at) => [one, at + 1])));
  };

  current = (): Promise<ShownOffer[]> =>
    Promise.resolve(
      this.#current.map((one, at) => ({
        ...this.#offers.get(one)!,
        number: at + 1,
        list: this.numbered.length,
        index: at + 1,
        current: true,
      })),
    );

  find = unused;
}

/** Every list the tools asked SearchService to make of the candidates. */
const listed: { ids: string[]; own: boolean }[] = [];
/** The options of every search the tools asked for. */
const searched: SearchOptions[] = [];

const toolsWith = (
  results: AiSearchResults,
  shown: Shown,
  values: Partial<Record<SettingKey, unknown>> = { 'search.modelPicks': true },
  /** The lowest price of each date of the window (stage 10, part 32c); none — no dates. */
  prices?: { checkIn: string; price: number; currency: string }[],
) => {
  shown.add(OFFERS);
  return new AiTools(
    {
      search: (_query, options = {}) => {
        searched.push(options);
        return Promise.resolve(results);
      },
      ...(prices === undefined ? {} : { datePrices: () => Promise.resolve(prices) }),
      // The code's list as it is; a choice — the same tours under new ids (a search of its own).
      aiList: (_searchId, offers, options) => {
        listed.push({ ids: offers.map((offer) => offer.id), own: options.own });
        const list = options.own
          ? offers.map((offer) => ({ ...offer, id: randomUUID(), searchId: randomUUID() }))
          : [...offers];
        shown.add(list);
        return Promise.resolve(list);
      },
    },
    { options: unused },
    shown,
    {
      get: (key: SettingKey) =>
        Promise.resolve(key in values ? values[key] : settingDefinition(key).default),
    } as never,
    { create: unused },
    { active: unused },
  );
};

const SEARCH = JSON.stringify({
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-12-01',
  check_in_to: '2026-12-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
});

const hotelsOf = (output: Record<string, unknown>) =>
  (output['offers'] as Record<string, unknown>[]).map((offer) => [offer['offer'], offer['hotel']]);

describe('the line of the beach of the candidates (stage 10, part 7)', () => {
  it('gives it to the model by the candidates it is known of, not in the list it chose (stage 10, part 65)', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith({ ...RESULTS, beachLines: { [id(3)]: 1, [id(5)]: 3 } }, shown);

    const result = await tools.call('search_tours', SEARCH, context);

    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates.map((one) => one['beach_line'])).toEqual([
      undefined,
      undefined,
      1,
      undefined,
      3,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    const chosen = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'B', 'C', 'E'] }),
      context,
    );
    expect(chosen.output).toMatchObject({ chosen_by: 'model' });
    const offers = chosen.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => [offer['hotel'], offer['beach_line']])).toEqual([
      ['Hotel 1', undefined],
      ['Hotel 2', undefined],
      ['Hotel 3', 1],
      ['Hotel 5', 3],
    ]);
    expect(chosen.list!.text).not.toContain('🏖');
  });
});

describe('the list the model chooses from the candidates of the code (stage 9, part 7)', () => {
  beforeEach(() => {
    listed.length = 0;
    searched.length = 0;
  });

  it('gives the candidates under letters, the required and those put back marked; nothing is numbered and no list goes yet', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };

    const result = await toolsWith(RESULTS, shown).call('search_tours', SEARCH, context);

    expect(searched.at(-1)).toMatchObject({ forAi: true, pageSize: 8, candidates: true });
    expect(result.output).toMatchObject({ status: 'choose', found: 10, places: 4 });
    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates.map((one) => one['label'])).toEqual(CANDIDATE_LABELS.slice(0, 10).split(''));
    expect(candidates.map((one) => one['hotel'])).toEqual(OFFERS.map((offer) => offer.hotelName));
    expect(candidates[0]).toMatchObject({
      required: 'самый дешёвый отель — обязательно в списке',
      put_back: null,
      why: 'cheapest',
      placement: 'DBL',
      departure_time: '10:15',
    });
    expect(candidates[1]).toMatchObject({ required: null, instant_confirmation: true });
    expect(candidates[5]).toMatchObject({ night_flight: true, departure_time: '02:30' });
    expect(candidates[9]).toMatchObject({ put_back: 'номер без окна', required: null });
    expect(JSON.stringify(candidates)).not.toContain('№');
    expect(result.output['customer_gets_list']).toBeUndefined();
    expect(result.list).toBeUndefined();
    expect(shown.numbered).toEqual([]);
    expect(context.choice?.places).toBe(4);
    const description = toolsWith(RESULTS, shown).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('status choose — список ещё не составлен');
  });

  it('tells the model no time and no night flight of a candidate with a scheduled flight', async () => {
    const regular = OFFERS.map((offer, at) =>
      at === 5
        ? { ...offer, raw: { ...(offer.raw as object), tour: 'Almaty Phuket Regular' } }
        : offer,
    );
    const results = resultsWith(regular, [id(1), id(2), id(3), id(4)]);
    const result = await toolsWith(results, new Shown()).call('search_tours', SEARCH, {
      conversationId: CONVERSATION,
    });
    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates[5]).not.toHaveProperty('departure_time');
    expect(candidates[5]).not.toHaveProperty('night_flight');
    expect(candidates[4]).toMatchObject({ departure_time: '10:15' });
  });

  it('tells the model no rating of the guests of a candidate: the best rated reads as «more» (stage 10, part 35a)', async () => {
    const rated: AiSearchResults = {
      ...RESULTS,
      picks: { ...RESULTS.picks, [id(3)]: 'top_rated' },
    };
    const result = await toolsWith(rated, new Shown()).call('search_tours', SEARCH, {
      conversationId: CONVERSATION,
    });
    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates[2]).toMatchObject({ hotel: 'Hotel 3', why: 'more' });
    for (const one of candidates) expect(one).not.toHaveProperty('guest_rating');
    expect(JSON.stringify(candidates)).not.toContain('top_rated');
  });

  it('takes the model’s choice: a list of its own, by price, numbered from №1 and sent', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(RESULTS, shown);
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['G', 'A', ' c ', 'E'] }),
      context,
    );

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({ chosen_by: 'model', customer_gets_list: true });
    expect(result.output['choice_refused']).toBeUndefined();
    expect(String(result.output['message'])).toContain('Список составлен по твоему выбору');
    expect(String(result.output['message'])).toContain('Кандидатов, которых нет в этом списке');
    expect(listed).toEqual([{ ids: [id(1), id(3), id(5), id(7)], own: true }]);
    expect(hotelsOf(result.output)).toEqual([
      ['№1', 'Hotel 1'],
      ['№2', 'Hotel 3'],
      ['№3', 'Hotel 5'],
      ['№4', 'Hotel 7'],
    ]);
    // What the search said of the candidate, under the new id of its copy.
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      why: 'cheapest',
    });
    expect(result.list?.text).toContain('Hotel 7');
    expect(result.list?.text).not.toContain('Hotel 2');
    expect(context.choice).toBeUndefined();
  });

  it('gives the dates with the list the model chose, each marked whether the list has it, not with the candidates (stage 10, part 32c)', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(RESULTS, shown, { 'search.modelPicks': true }, [
      { checkIn: '2026-12-02', price: 900, currency: 'USD' },
      { checkIn: '2026-12-03', price: 950, currency: 'USD' },
      { checkIn: '2026-12-05', price: 980, currency: 'USD' },
    ]);
    const week = JSON.stringify({ ...(JSON.parse(SEARCH) as object), check_in_to: '2026-12-08' });

    const choose = await tools.call('search_tours', week, context);
    expect(choose.output['status']).toBe('choose');
    expect(choose.output).not.toHaveProperty('dates');
    expect(choose.output).not.toHaveProperty('cheapest_dates');

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['G', 'A', ' c ', 'E'] }),
      context,
    );
    expect(result.output['dates']).toHaveLength(3);
    // Every hotel of the list departs on the 3rd: the lowest price of the list, Hotel 1's.
    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2026-12-02', price: '900 USD', in_list: false },
      { check_in: '2026-12-03', price: '1 000 USD', in_list: true },
      { check_in: '2026-12-05', price: '980 USD', in_list: false },
    ]);
    expect(String(result.output['message'])).toContain('советуя один-два варианта');
  });

  it('takes the Cyrillic letters that look like the labels', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(RESULTS, shown);
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['А', 'В', 'С', 'Е'] }),
      context,
    );

    expect(result.output['chosen_by']).toBe('model');
    expect(listed.at(-1)).toEqual({ ids: [id(1), id(2), id(3), id(5)], own: true });
  });

  it.each([
    ['unknown', ['A', 'C', 'E', 'Z']],
    ['repeated', ['A', 'C', 'C', 'E']],
    ['count', ['A', 'C', 'E']],
    ['required', ['B', 'C', 'E', 'G']],
    ['put_back', ['A', 'C', 'E', 'K']],
  ])(
    'refuses a choice it cannot take (%s) and lists the code’s list, the customer none the wiser',
    async (reason, labels) => {
      const shown = new Shown();
      const context: ToolContext = { conversationId: CONVERSATION };
      const tools = toolsWith(RESULTS, shown);
      await tools.call('search_tours', SEARCH, context);

      const result = await tools.call('choose_offers', JSON.stringify({ labels }), context);

      expect(result.output).toMatchObject({
        chosen_by: 'code',
        choice_refused: reason,
        customer_gets_list: true,
      });
      expect(result.error).toBe(`choice_refused: ${reason}`);
      expect(String(result.output['message'])).toContain('Твой выбор не принят');
      expect(String(result.output['message'])).toContain('Кандидатов, которых нет в этом списке');
      expect(listed).toEqual([{ ids: [id(1), id(2), id(3), id(4)], own: false }]);
      expect(hotelsOf(result.output).map(([, hotel]) => hotel)).toEqual([
        'Hotel 1',
        'Hotel 2',
        'Hotel 3',
        'Hotel 4',
      ]);
      expect(result.list?.count).toBe(4);
      expect(context.choice).toBeUndefined();
    },
  );

  it('answers that there is nothing to choose when no list waits', async () => {
    const result = await toolsWith(RESULTS, new Shown()).call(
      'choose_offers',
      JSON.stringify({ labels: ['A'] }),
      { conversationId: CONVERSATION },
    );

    expect(result.error).toBe('nothing_to_choose');
  });

  it('settles a list the model did not choose with the code’s list, once', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(RESULTS, shown);
    await tools.call('search_tours', SEARCH, context);

    const list = await tools.settleChoice(context);

    expect(list?.count).toBe(4);
    expect(list?.text).toContain('Hotel 4');
    expect(shown.numbered).toEqual([[id(1), id(2), id(3), id(4)]]);
    expect(context.choice).toBeUndefined();
    expect(await tools.settleChoice(context)).toBeUndefined();
  });

  it('lists the code’s list at once when no request is left for a choice, or there is nothing to choose', async () => {
    const late: ToolContext = { conversationId: CONVERSATION, choiceAllowed: false };
    const result = await toolsWith(RESULTS, new Shown()).call('search_tours', SEARCH, late);

    expect(result.output).toMatchObject({ status: 'found', customer_gets_list: true });
    expect(result.output['candidates']).toBeUndefined();
    expect(hotelsOf(result.output).map(([, hotel]) => hotel)).toEqual([
      'Hotel 1',
      'Hotel 2',
      'Hotel 3',
      'Hotel 4',
    ]);
    expect(listed).toEqual([{ ids: [id(1), id(2), id(3), id(4)], own: false }]);
    expect(late.choice).toBeUndefined();

    const four = resultsWith(OFFERS.slice(0, 4), [id(1), id(2), id(3), id(4)]);
    const few: ToolContext = { conversationId: CONVERSATION };
    const plain = await toolsWith(four, new Shown()).call('search_tours', SEARCH, few);
    expect(plain.output).toMatchObject({ status: 'found', customer_gets_list: true });
    expect(few.choice).toBeUndefined();
  });

  it('searches as before with the setting off: no candidates asked, the list of the search numbered', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const { candidates: _none, ...before } = RESULTS;

    const result = await toolsWith(before, shown, {}).call('search_tours', SEARCH, context);

    expect(_none).toBeDefined();
    // Stage 10, part 19: no budget — the list of three levels of price.
    expect(searched.at(-1)).toEqual({
      conversationId: CONVERSATION,
      pageSize: 8,
      forAi: true,
      levels: true,
      // Stage 10, part 92: the places of the children.
      childPlaces: 'default',
    });
    expect(result.output).toMatchObject({ status: 'found', customer_gets_list: true });
    expect(listed).toEqual([]);
    expect(shown.numbered).toEqual([[id(1), id(2), id(3), id(4)]]);
  });

  it('keeps the list the customer has when the same search comes again: list_unchanged, nothing to choose', async () => {
    const shown = new Shown();
    const first: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(RESULTS, shown);
    await tools.call('search_tours', SEARCH, first);
    await tools.call('choose_offers', JSON.stringify({ labels: ['A', 'C', 'E', 'G'] }), first);
    const copies = shown.numbered.at(-1)!;

    const again: ToolContext = { conversationId: CONVERSATION };
    const result = await tools.call('search_tours', SEARCH, again);

    expect(result.output).toMatchObject({ status: 'found', list_unchanged: true });
    expect(result.output['candidates']).toBeUndefined();
    expect(result.list).toBeUndefined();
    expect(again.choice).toBeUndefined();
    expect(shown.numbered.at(-1)).toEqual(copies);
    expect(hotelsOf(result.output).map(([, hotel]) => hotel)).toEqual([
      'Hotel 1',
      'Hotel 3',
      'Hotel 5',
      'Hotel 7',
    ]);
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      why: 'cheapest',
    });
  });
});

describe('the levels of price of a list without a budget (stage 10, part 19)', () => {
  /** Hotels 1–3 budget, 4–6 middle, 7–10 upper; the code's list — 1, 4, 5, 7. */
  const LEVELLED: AiSearchResults = {
    ...resultsWith(OFFERS, [id(1), id(4), id(5), id(7)]),
    priceLevels: Object.fromEntries(
      OFFERS.map(
        (offer, at) => [offer.id, at < 3 ? 'budget' : at < 6 ? 'middle' : 'upper'] as const,
      ),
    ),
  };
  const levelsOf = (output: Record<string, unknown>) =>
    (output['offers'] as Record<string, unknown>[]).map((offer) => [
      offer['hotel'],
      offer['price_level'],
    ]);

  it('asks the levels without a budget, gives each candidate its level and the levels to choose', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };

    const result = await toolsWith(LEVELLED, shown).call('search_tours', SEARCH, context);

    expect(searched.at(-1)).toMatchObject({ levels: true, candidates: true });
    expect(result.output).toMatchObject({
      status: 'choose',
      places: 4,
      price_levels: { budget: 1, middle: 2, upper: 1 },
    });
    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates.map((one) => one['price_level'])).toEqual([
      'budget',
      'budget',
      'budget',
      'middle',
      'middle',
      'middle',
      'upper',
      'upper',
      'upper',
      'upper',
    ]);
    expect(context.choice?.levels).toEqual({ budget: 1, middle: 2, upper: 1 });
  });

  it('refuses a choice short of a level: the code’s list goes, each offer with its level', async () => {
    const logged = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(LEVELLED, shown);
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'B', 'C', 'D'] }),
      context,
    );

    expect(result.output).toMatchObject({ chosen_by: 'code', choice_refused: 'levels' });
    // Logged with the candidates of each level: how often, seen on the server (the final review).
    expect(logged).toHaveBeenCalledWith(
      'choice refused: levels; needed {"budget":1,"middle":2,"upper":1}, candidates {"budget":3,"middle":3,"upper":4}, chosen {"budget":3,"middle":1}',
    );
    expect(levelsOf(result.output)).toEqual([
      ['Hotel 1', 'budget'],
      ['Hotel 4', 'middle'],
      ['Hotel 5', 'middle'],
      ['Hotel 7', 'upper'],
    ]);
  });

  it('takes a choice of the levels of the code’s list, each offer with its level', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(LEVELLED, shown);
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'E', 'F', 'H'] }),
      context,
    );

    expect(result.output).toMatchObject({ chosen_by: 'model' });
    expect(levelsOf(result.output)).toEqual([
      ['Hotel 1', 'budget'],
      ['Hotel 5', 'middle'],
      ['Hotel 6', 'middle'],
      ['Hotel 8', 'upper'],
    ]);
    expect(result.list!.text).not.toMatch(/budget|middle|upper|бюджетн|средн/iu);
  });

  it('takes a choice without a level whose every candidate flies in the deep of the night (the final review)', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    // Hotel 6 (a flight at 02:30) the one upper; the code's list — 1, 4, 5, 6.
    const nightUpper: AiSearchResults = {
      ...resultsWith(OFFERS, [id(1), id(4), id(5), id(6)]),
      priceLevels: Object.fromEntries(
        OFFERS.map(
          (offer, at) => [offer.id, at < 3 ? 'budget' : at === 5 ? 'upper' : 'middle'] as const,
        ),
      ),
    };
    const tools = toolsWith(nightUpper, shown);
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'D', 'E', 'G'] }),
      context,
    );

    expect(result.output).toMatchObject({ chosen_by: 'model' });
    expect(levelsOf(result.output).map(([, level]) => level)).toEqual([
      'budget',
      'middle',
      'middle',
      'middle',
    ]);
  });

  it('asks no levels with a budget named', async () => {
    const shown = new Shown();
    const budgeted = {
      ...(JSON.parse(SEARCH) as Record<string, unknown>),
      budget_max: 2_000,
      budget_currency: 'USD',
    };

    await toolsWith(RESULTS, shown).call('search_tours', JSON.stringify(budgeted), {
      conversationId: CONVERSATION,
    });

    expect(searched.at(-1)!.levels).toBeUndefined();
  });
});

describe('the airline the model reads in the tour of each candidate (stage 10, part 32a)', () => {
  const TOURS = ['VN: Фукуок из Алматы рейсы FlyDubai', 'Almaty Phuket Regular'];
  const toured = OFFERS.map((offer, at) => ({
    ...offer,
    raw: { ...offer.raw, tour: TOURS[at % 2] },
  }));

  beforeEach(() => {
    listed.length = 0;
  });

  it('gives the candidates their tours; takes the airline a tour names, not one it does not', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(
      resultsWith(
        toured,
        toured.slice(0, 4).map((offer) => offer.id),
      ),
      shown,
    );
    const search = await tools.call('search_tours', SEARCH, context);
    const candidates = search.output['candidates'] as Record<string, unknown>[];
    expect(candidates.slice(0, 2).map((one) => one['tour'])).toEqual(TOURS);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({
        labels: ['A', 'B', 'C', 'D'],
        airlines: [
          { label: 'A', airline: 'FlyDubai' },
          { label: 'B', airline: 'Air Astana' },
          { label: 'C', airline: null },
        ],
      }),
      context,
    );

    expect(result.output['chosen_by']).toBe('model');
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['airline'])).toEqual(['Flydubai', null, null, null]);
    expect(offers[0]).toMatchObject({ tour: TOURS[0], includes: null });
    expect(result.list?.text.split('\n')).toContain('✈️ Flydubai');
  });

  it('reads a choice written without the airlines as before', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(
      resultsWith(
        toured,
        toured.slice(0, 4).map((offer) => offer.id),
      ),
      shown,
    );
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'B', 'C', 'D'] }),
      context,
    );

    expect(result.error).toBeUndefined();
    expect(result.input).toEqual({ labels: ['A', 'B', 'C', 'D'] });
    expect(
      (result.output['offers'] as Record<string, unknown>[]).map((one) => one['airline']),
    ).toEqual([null, null, null, null]);
  });
});
