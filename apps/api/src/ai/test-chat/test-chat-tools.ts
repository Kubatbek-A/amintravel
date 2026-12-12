import type { SearchService } from '../../search/search.service.js';
import { type AiSearchMethod, AiTools } from '../ai-tools.js';
import type { ChildBedAsksStore } from '../child-bed-asks.js';

type ToolArgs = ConstructorParameters<typeof AiTools>;

/** The search as a customer's turn has it (SearchService): every method the tools ask. */
export type TurnSearch = Pick<SearchService, AiSearchMethod>;

/**
 * What the tools of a customer's turn are made of — AiTurnModule gives AiTools these by injection —
 * but the offers shown and the leads, which are a conversation's. The names are AiTools' own (its
 * properties), which the test of the test chat compares with the tools'.
 */
export interface TurnToolDeps {
  search: TurnSearch;
  options: ToolArgs[1];
  settings: ToolArgs[3];
  prompts: ToolArgs[5];
  knowledge: NonNullable<ToolArgs[6]>;
  hotels: NonNullable<ToolArgs[7]>;
  links: NonNullable<ToolArgs[8]>;
  variants: NonNullable<ToolArgs[9]>;
  linkSearch: NonNullable<ToolArgs[10]>;
  destinations: NonNullable<ToolArgs[11]>;
  hotelFinder: NonNullable<ToolArgs[12]>;
  contents: NonNullable<ToolArgs[13]>;
  priority: NonNullable<ToolArgs[14]>;
  /** The final price by the draft of a claim (stage 10, part 41). */
  finalPrice: NonNullable<ToolArgs[15]>;
  /** The agency's excursion tours (stage 10, part 97). */
  excursions: NonNullable<ToolArgs[18]>;
}

/**
 * The world of the test (TestChatWorld): the offers it showed, the leads it only describes; what
 * its history was sent of the excursion tours (stage 10, part 99: the marks of the files).
 */
export type TestChatToolWorld = ToolArgs[2] &
  ToolArgs[4] &
  ChildBedAsksStore & { excursionsSent?: () => SentExcursion };

import type { SentExcursion } from '../../excursions/excursion-tours.js';
import { NOTHING_SENT } from '../excursion-posters.js';

/** The options as given, without the conversation. */
function withoutConversation<T extends { conversationId?: string }>(
  options: T,
): Omit<T, 'conversationId'> {
  const rest = { ...options };
  delete rest.conversationId;
  return rest;
}

/**
 * The search of a customer's turn for the test chat (stage 10, part 14): every method, everything
 * passed on as the tools give it, but `conversationId` — the test's turn is no conversation
 * (`searches.conversation_id` is a conversation's); its searches and lists are stored without one.
 */
export function searchWithoutConversation(search: TurnSearch): TurnSearch {
  return {
    search: (query, options = {}) => search.search(query, withoutConversation(options)),
    datePrices: (searchId) => search.datePrices(searchId),
    departuresTo: (country) => search.departuresTo(country),
    aiList: (searchId, offers, options) =>
      search.aiList(searchId, offers, withoutConversation(options)),
    countriesOfPlace: (place) => search.countriesOfPlace(place),
    emptyLook: (query, searched, place) => search.emptyLook(query, searched, place),
    nearDates: (query, searched, ask) => search.nearDates(query, searched, ask),
    searchOffers: (searchId, limit, scope) => search.searchOffers(searchId, limit, scope),
    agencyHotels: (searchId, youngestChild) => search.agencyHotels(searchId, youngestChild),
    offersByIds: (ids) => search.offersByIds(ids),
  };
}

/**
 * The tools of the test chat (stage 6, part 5b; stage 10, part 14: «пусть тест чат работает так
 * же, как и в вотсапе»): AiTools made of what a customer's turn is made of, with these differences
 * only — each for there being no conversation of a customer.
 */
export function testChatTools(deps: TurnToolDeps, world: TestChatToolWorld): AiTools {
  return new AiTools(
    // The searches are stored without a conversation: the turn's id is not one.
    searchWithoutConversation(deps.search),
    deps.options,
    // The offers shown are the test's, numbered in its row (`ai_test_turns.shown`), not a
    // conversation's.
    world,
    deps.settings,
    // No lead is made: `create_lead` is simulated, the report tells what the AI would hand over.
    world,
    deps.prompts,
    deps.knowledge,
    deps.hotels,
    deps.links,
    // The search of the variants of a hotel is stored without a conversation too.
    {
      variantsOf: (offerId, options = {}) =>
        deps.variants.variantsOf(offerId, withoutConversation(options)),
    },
    deps.linkSearch,
    deps.destinations,
    deps.hotelFinder,
    deps.contents,
    deps.priority,
    deps.finalPrice,
    // The bed of the only child: the test's own, which the history tells too (TestChatWorld.of).
    world,
    // The request before: the test's own memory of the turn (the default).
    undefined,
    // The agency's excursion tours (stage 10, part 97): the worker's own; the lead only «made»;
    // what was sent — the test's history (stage 10, part 99).
    {
      active: (after) => deps.excursions.active(after),
      sent: () => Promise.resolve(world.excursionsSent?.() ?? NOTHING_SENT),
    },
  );
}
