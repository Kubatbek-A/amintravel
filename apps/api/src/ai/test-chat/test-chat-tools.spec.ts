import { readFileSync } from 'node:fs';
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { NO_EXCURSIONS } from '../../excursions/excursion-tours.js';
import { NO_DESTINATIONS } from '../../destinations/destination-calendar.js';
import { NO_LINK_SEARCH } from '../../hotels/hotel-link-search.js';
import { NO_HOTEL_LINKS } from '../../hotels/hotel-links.js';
import { NO_KNOWLEDGE } from '../../knowledge/knowledge-search.js';
import { NO_PRIORITY_HOTELS } from '../../priority-hotels/priority-hotels.js';
import { NO_HOTEL_DETAILS } from '../../search/hotel-details.js';
import { NO_HOTEL_FINDER } from '../../search/hotel-finder.js';
import { NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';
import { NO_FINAL_PRICE } from '../../search/final-price.js';
import { NO_OFFER_CONTENTS } from '../../search/offer-contents.js';
import { type StoredOffer, toOfferSummary } from '../../search/search-store.js';
import type {
  AiSearchResponse,
  AiSearchResults,
  SearchOptions,
} from '../../search/search.service.js';
import { AI_SEARCH_METHODS, AiTools } from '../ai-tools.js';
import { childBedDecision } from '../child-bed-asks.js';
import type { ShownOffer } from '../conversation-offers.js';
import {
  searchWithoutConversation,
  type TestChatToolWorld,
  testChatTools,
  type TurnSearch,
  type TurnToolDeps,
} from './test-chat-tools.js';
import { TestChatWorld } from './test-chat-world.js';

/*
 * The test chat works as WhatsApp does (stage 10, part 14; the owner, 2026-11-19): its tools are
 * a customer's turn's, but for the conversation — none of the customer (testChatTools).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12';

const offer = (id: string, hotel: string, resort: string): StoredOffer => ({
  id,
  searchId: 's1',
  rank: 1,
  supplierId: 'sup',
  supplierCode: 'samo',
  externalOfferId: `0x${id}`,
  request: {},
  hotelExternalId: hotel,
  hotelName: hotel,
  resortExternalId: resort,
  resortName: resort,
  stars: 5,
  category: '5*',
  room: 'Standard',
  meal: 'BB',
  checkIn: '2026-12-26',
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
  raw: { tour: 'ОАЭ из Бишкека' },
  hotelKey: `sup:${hotel}`,
  createdAt: new Date('2026-11-19T00:00:00.000Z'),
});

/** The search of the owner's case (19.11.2026 19:30): «а есть на новый год?» after Абу-Даби. */
const NEW_YEAR = {
  departure: null,
  country: 'ОАЭ',
  resorts: [],
  check_in_from: '2026-12-24',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Абу-Даби',
  new_year: true,
  direction: 'Abu Dhabi',
  cheaper: true,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

/** The six directions of the UAE the search found (the answer of 19:30 and 19:38). */
const UAE = ['Abu Dhabi', 'Dubai', 'Sharjah', 'Ras Al Khaimah', 'Fujairah', 'Ajman'];
const ABU_DHABI = offer('a1', 'Abu Dhabi Hotel', 'Abu Dhabi');

const results = (offers: StoredOffer[]): AiSearchResults => ({
  kind: 'results',
  searchId: 's1',
  partial: false,
  cached: false,
  searchedAt: '2026-11-19T00:00:00.000Z',
  suppliers: [],
  total: offers.length,
  offers: offers.map((one) => toOfferSummary(one)),
});

/**
 * The search of the suppliers as SearchService answers the AI: the directions to choose from when
 * the AI names none (aiScope: neither `direction` nor `destination`), else the list of the one named.
 */
const scoped = (_query: SearchQuery, options: SearchOptions): AiSearchResponse =>
  (options.direction ?? options.destination ?? null) === null
    ? {
        ...results([]),
        total: UAE.length,
        directions: UAE.map((name) => ({
          name,
          otherNames: [],
          hotels: 1,
          price: 1500,
          currency: 'USD',
          priceKgs: null,
          tours: [],
          departureTimes: [],
        })),
      }
    : results([ABU_DHABI]);

/** Every method the tools ask, recording what the search is asked. */
function recording(answer: (query: SearchQuery, options: SearchOptions) => AiSearchResponse) {
  const asked: { query: SearchQuery; options: SearchOptions }[] = [];
  const search: TurnSearch = {
    search: (query, options = {}) => {
      asked.push({ query, options });
      return Promise.resolve(answer(query, options));
    },
    datePrices: () => Promise.resolve([]),
    departuresTo: () => Promise.resolve([]),
    aiList: (_searchId, offers) => Promise.resolve([...offers]),
    countriesOfPlace: () => Promise.resolve([]),
    emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
    nearDates: () => Promise.resolve(undefined),
    searchOffers: () => Promise.resolve([]),
    agencyHotels: () => Promise.resolve(new Map()),
    offersByIds: () => Promise.resolve([]),
  };
  return { search, asked };
}

/** The offers shown and the leads: the conversation's for the turn, the test's for the test chat. */
function worldOf(offers: readonly StoredOffer[]): TestChatToolWorld {
  let numbered: readonly string[] = [];
  return {
    number: (_id, ids) => {
      numbered = ids;
      return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
    },
    find: unused,
    current: () =>
      Promise.resolve(
        numbered.map((id, at): ShownOffer => ({
          ...offers.find((one) => one.id === id)!,
          number: at + 1,
          list: 1,
          index: at + 1,
          current: true,
        })),
      ),
    create: unused,
    of: () => Promise.resolve(null),
    keep: () => Promise.resolve(),
  };
}

/** What AiTurnModule gives AiTools, but the offers shown and the leads. */
const depsOf = (search: TurnSearch): TurnToolDeps => ({
  search,
  options: { options: unused },
  settings,
  prompts: { active: unused },
  knowledge: NO_KNOWLEDGE,
  hotels: NO_HOTEL_DETAILS,
  links: NO_HOTEL_LINKS,
  variants: NO_HOTEL_VARIANTS,
  linkSearch: NO_LINK_SEARCH,
  destinations: NO_DESTINATIONS,
  hotelFinder: NO_HOTEL_FINDER,
  contents: NO_OFFER_CONTENTS,
  priority: NO_PRIORITY_HOTELS,
  finalPrice: NO_FINAL_PRICE,
  excursions: NO_EXCURSIONS,
});

/** The tools of a customer's turn over these: every argument, as the injection gives them. */
const turnTools = (deps: TurnToolDeps, world: TestChatToolWorld) =>
  new AiTools(
    deps.search,
    deps.options,
    world,
    deps.settings,
    world,
    deps.prompts,
    deps.knowledge,
    deps.hotels,
    deps.links,
    deps.variants,
    deps.linkSearch,
    deps.destinations,
    deps.hotelFinder,
    deps.contents,
    deps.priority,
    deps.finalPrice,
    undefined,
    undefined,
    // The agency's excursion tours (stage 10, part 97): the worker's own.
    deps.excursions,
  );

/** The properties of the tools that hold what they are made of (not their definitions). */
const madeOf = (tools: AiTools): Record<string, unknown> =>
  Object.fromEntries(Object.entries(tools).filter(([key]) => key !== 'definitions'));

describe('the tools of the test chat are those of a customer turn (stage 10, part 14)', () => {
  it('passes on every method of the search the tools ask — and the tools ask no other', () => {
    const { search } = recording(scoped);
    expect(Object.keys(searchWithoutConversation(search)).sort()).toEqual(
      [...AI_SEARCH_METHODS].sort(),
    );
    // A method the tools start asking is in the list, so the test chat passes it on too.
    const source = readFileSync(new URL('../ai-tools.ts', import.meta.url), 'utf8');
    const asked = new Set([...source.matchAll(/this\.search\.(\w+)/gu)].map((match) => match[1]));
    expect([...asked].sort()).toEqual([...AI_SEARCH_METHODS].sort());
  });

  it('is made of what the turn is made of: the same services, but the search and the variants without the conversation and the offers shown and the leads of the test', () => {
    const deps = depsOf(recording(scoped).search);
    const world = worldOf([]);
    const turn = madeOf(turnTools(deps, world));
    const chat = madeOf(testChatTools(deps, world));
    // An argument the tools get one day and the test chat does not pass — another set of names.
    // Stage 10, part 92: the bed of the only child — the test's own, in memory (childBeds); part
    // 93 — the request before, in memory too (lastSearches).
    expect(Object.keys(chat).sort()).toEqual(
      [...Object.keys(deps), 'shown', 'leads', 'childBeds', 'lastSearches'].sort(),
    );
    expect(Object.keys(chat).sort()).toEqual(Object.keys(turn).sort());
    for (const [key, value] of Object.entries(turn)) {
      // The request before (stage 10, part 93): the test chat's own memory of the turn. The
      // excursion tours (stage 10, part 99): the worker's own, what was sent — the test's history.
      if (
        key === 'search' ||
        key === 'variants' ||
        key === 'lastSearches' ||
        key === 'excursions'
      ) {
        expect(chat[key]).not.toBe(value);
      } else if (key === 'childBeds') {
        // The world's own (stage 10, part 92): it outlives the turn through the history.
        expect(chat[key]).toBe(world);
      } else expect(chat[key]).toBe(value);
    }
  });

  it('asks the search with what the turn asks it, but the conversation — direction, New Year, cheaper, and each room', async () => {
    const rooms = {
      ...NEW_YEAR,
      cheaper: false,
      adults: 3,
      rooms: [
        { adults: 2, children_ages: [] },
        { adults: 1, children_ages: [] },
      ],
    };
    const asks = async (make: typeof turnTools | typeof testChatTools) => {
      const { search, asked } = recording(() => ({ kind: 'unavailable', reason: 'no_suppliers' }));
      const tools = make(depsOf(search), worldOf([]));
      for (const input of [NEW_YEAR, rooms]) {
        await tools.call('search_tours', JSON.stringify(input), { conversationId: CONVERSATION });
      }
      return asked;
    };
    const turn = await asks(turnTools);
    const chat = await asks(testChatTools);

    expect(turn.map((one) => one.options.conversationId)).toEqual([
      CONVERSATION,
      CONVERSATION,
      CONVERSATION,
    ]);
    expect(turn[0]!.options).toMatchObject({
      direction: 'Abu Dhabi',
      destination: 'Абу-Даби',
      newYear: true,
      cheaper: true,
    });
    expect(turn.slice(1).map((one) => one.query.adults)).toEqual([2, 1]);
    expect(chat).toEqual(
      turn.map(({ query, options }) => {
        const rest = { ...options };
        delete rest.conversationId;
        return { query, options: rest };
      }),
    );
  });

  it('lists Абу-Даби for «а есть на новый год?» after Абу-Даби, not the directions of the UAE (19.11.2026 19:30)', async () => {
    const { search } = recording(scoped);
    const tools = testChatTools(depsOf(search), worldOf([ABU_DHABI]));

    const result = await tools.call('search_tours', JSON.stringify(NEW_YEAR), {
      conversationId: CONVERSATION,
    });

    expect(result.output['status']).toBe('found');
    expect(result.output['offers']).toMatchObject([{ offer: '№1', hotel: 'Abu Dhabi Hotel' }]);
    expect(result.list?.text).toContain('Abu Dhabi Hotel');
  });
});

describe('the question of the bed of the only child in the test chat (stage 10, part 92)', () => {
  const load = (messages: { author: 'customer' | 'ai'; text: string }[]) =>
    TestChatWorld.load(
      {} as never,
      CONVERSATION,
      { messages: messages.map((message) => ({ ...message, voice: false })), shown: [] },
      { prompts: { active: unused }, now: () => new Date() },
    );
  const decide = async (world: TestChatWorld) =>
    childBedDecision(
      { adults: 2, childrenAges: [6], ownBedFrom: 2 },
      null,
      await world.of(world.turnId),
      true,
    ).kind;

  it('counts the question asked when the history has it: a search without the answer is made', async () => {
    const asked = await load([
      { author: 'customer', text: 'Турция, нас двое и ребёнок 6 лет' },
      { author: 'ai', text: 'Нужна ли ребёнку отдельная кровать?' },
      { author: 'customer', text: 'в июне' },
    ]);
    const fresh = await load([{ author: 'customer', text: 'Турция, нас двое и ребёнок 6 лет' }]);

    expect(await decide(asked)).toBe('search');
    expect(await decide(fresh)).toBe('ask');
  });

  it('keeps what the tools keep for the turn', async () => {
    const world = await load([{ author: 'customer', text: 'Турция' }]);

    await world.keep(world.turnId, { party: '2:6', state: 'needed' });

    expect(await world.of(world.turnId)).toEqual({ party: '2:6', state: 'needed' });
  });
});
