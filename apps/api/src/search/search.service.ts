import { createHash } from 'node:crypto';
import {
  type ApiErrorIssue,
  type ChildPlaces,
  type KgsRates,
  type MealClass,
  mealClassOf,
  type OfferChoice,
  type OfferPickReason,
  parseDirectionNames,
  type PartyFit,
  type PriorityHotelMark,
  SEARCH_MAX_DAYS_AHEAD,
  SEARCH_PAGE_SIZE,
  type SearchOffersResponse,
  type SearchQuery,
  type SearchResponse,
  type SearchResults,
  type SearchSupplierStatus,
  SETTINGS,
  type SupplierErrorKind,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Search } from '../db/schema.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches } from '../hotels/hotel-matches.js';
import {
  type BookingBeach,
  beachLineOf,
  bookingBeachOf,
  type HotelFacts,
} from '../hotels/hotel-facts.js';
import { HotelLinks } from '../hotels/hotel-links.js';
import { KompasPages } from '../hotels/kompas-pages.js';
import { type PriorityHit, PriorityHotels } from '../priority-hotels/priority-hotels.js';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer, SupplierUnreadRow } from '../suppliers/travel-supplier.js';
import {
  aiScope,
  asksDirection,
  cheaperBefore,
  customerPlaceName,
  customerRegion,
  placesSaid,
  type Direction,
  mealRulesOf,
  type ResortRegion,
  type Scope,
  type ScopeFacts,
} from './ai-scope.js';
import { resortKey, SearchCatalog, type SupplierPlan } from './search-catalog.js';
import {
  addDays,
  AGENCY_WINDOW_DAYS,
  agencyGroups,
  canHoldOccasion,
  canSpanNewYear,
  dateIn,
  type DateWindow,
  narrowRange,
  newYearDays,
  occasionWindows,
  normalizeName,
  panelKey,
  planRequests,
  queryHash,
  type RequestRange,
  SEARCH_TIME_ZONE,
  SEARCH_WINDOW_DAYS,
  splitDates,
  splitWindows,
  WINDOWS_PER_SLOT,
} from './search-plan.js';
import {
  calendarDays,
  type DepartureCalendar,
  departureWindows,
  spanOf,
} from './search-calendar.js';
import { heldRanks, townsKey } from './holiday-direction.js';
import {
  LATER_PAGES_KEEP,
  LATER_PAGES_SHARE,
  type PageLane,
  type PageLeave,
  PageTurns,
} from './search-pages.js';
import { dropRegularBesideCharter, isRegularOffer } from './flight-kind.js';
import {
  askedTourIds,
  charterDatesNear,
  charterTourIds,
  detailsFit,
  type FlightAsk,
  flightAskOf,
  flightKey,
  fitsFlight,
  flightName,
  flightsOfGroups,
  freshBlockDates,
  freshTours,
  hasCharterDay,
} from './flight-filter.js';
import {
  compareOffers,
  dropReasonOf,
  dropTwinOffers,
  hotelKeyOf,
  keepsOffer,
  missingBudgetRates,
  toOfferRecord,
} from './search-results.js';
import { answerStatus, bothRows, hasRows, RowTally, withRows } from './row-report.js';
import { isBlockTour } from '../destinations/destination-calendar.js';
import {
  EMPTY_LOOK_MS,
  type EmptyLook,
  type NearestDate,
  nearestDates,
  nearestWindow,
  noSeatDates,
  windowChunks,
} from './empty-look.js';
import { NEAR_DATES_MS, nearWindow } from './near-dates.js';
import { readOfferRaw } from './offer-details.js';
import {
  cheaperBesides,
  cheapestAllowed,
  listableDirection,
  type PickCandidate,
  pickCandidatesChartersFirst,
  pickChartersFirst,
  type PickOptions,
  type PriceLevel,
  type PutBackReason,
  type RequiredReason,
} from './offer-pick.js';
import {
  fitsSearch,
  OfferStudy,
  offerChoiceOf,
  studiedVariant,
  studyTally,
} from './offer-study.js';
import {
  asksRoomOnly,
  dropRoomOnly,
  fitsMealFrom,
  isRoomOnly,
  mealClassesFrom,
  onlyRoomOnly,
} from './room-only.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS } from './search-deadline.js';
import { type RequestTally, tallyRequests } from '../suppliers/request-tally.js';
import {
  offerHotelKey,
  offerRecordOf,
  type OfferRecord,
  SearchStore,
  type StoredOffer,
  toOfferSummary,
} from './search-store.js';
import { chooseVariant, needsStudy, type VariantParty } from './suitable-variant.js';
import { fittingPool } from './fitting-list.js';

/** The deadline of a search, in a module of its own (stage 9, part 6): HotelVariants reads it too. */
export { SEARCH_DEADLINE, SEARCH_DEADLINE_MS } from './search-deadline.js';

/** A request the server refuses after reading it (a date that has passed): an HTTP 400. */
export class SearchQueryError extends Error {
  override readonly name = 'SearchQueryError';
  constructor(readonly issues: ApiErrorIssue[]) {
    super('the search request cannot be searched');
  }
}

/** Where SearchService writes its lines. PinoLogger fits it. */
export interface SearchLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

export interface SearchOptions {
  /** The manager who searches; none for the AI. */
  managerId?: string;
  /**
   * The conversation whose AI searches (stage 4); none in the admin panel. Stored with a search
   * that runs; results the cache gives back stay the earlier search's.
   */
  conversationId?: string;
  /** Offers in the answer; the rest are read by page. */
  pageSize?: number;
  /**
   * The AI's search (stage 6, part 5c): one offer per hotel in the answer (the best of each by
   * `hotel_key`), and the links of the hotels for the customer with the searches of the missing
   * ones queued; the panel's search gets every offer, with the links known, queueing nothing.
   */
  forAi?: boolean;
  /**
   * The AI's search of a caller that reads the offers itself (stage 10, part 49:
   * `compare_departures` — 29 s on average): the search as `forAi` makes it (by days, without twins
   * and Room Only, the same key of the cache), but no list of the AI — no study of a family's
   * hotels, no flights of the list, no searches of the links: the page of the panel.
   */
  listless?: boolean;
  /**
   * The search of one hotel (stage 9, part 1: `find_hotel_tours`): each supplier is asked for its
   * own of these hotels only — one that has none of them, or cannot search by hotel, is not asked —
   * and the offers of other hotels are dropped; the page is one offer per date of the departure.
   * `key` — the hotel (its canonical key); `windows` — the dates asked instead of `checkIn`, each in
   * one request (the nearest dates before and after the customer's, at once).
   */
  hotel?: {
    key: string;
    at: readonly { supplierId: string; hotelExternalId: string }[];
    windows?: readonly DateWindow[];
  };
  /**
   * The suppliers are asked anew whatever `search.cacheMinutes` holds (stage 10, part 84:
   * «Обновить варианты»); the answer is stored all the same.
   */
  fresh?: boolean;
  /**
   * The AI's search whose list the model chooses (stage 9, part 7: `search.modelPicks`): the
   * candidates of the list come with the results (AiCandidates), and the list is not stored until
   * it is shown (aiList).
   */
  candidates?: boolean;
  /**
   * The AI's search «на Новый год» (stage 10, part 3: `search_tours.new_year`): the dates are asked
   * in the windows of the New Year (newYearWindows), the list has the trips that hold its night.
   */
  newYear?: boolean;
  /**
   * The days the trip must hold (stage 10, part 16: `search_tours.must_include`), in place of the
   * New Year's: asked in their windows (occasionWindows), the list has the trips that hold them.
   */
  occasion?: DateWindow;
  /** The direction of the country the customer chose (stage 10, part 3: `search_tours.direction`). */
  direction?: string | null;
  /** The destination the AI names the list by (`search_tours.destination`): a direction too. */
  destination?: string | null;
  /**
   * «Показать дешевле» (stage 10, part 4: `search_tours.cheaper`): the AI's list gives the agency's
   * hotels no places of their own — the list by the rules of stage 9, from the cheapest.
   */
  cheaper?: boolean;
  /**
   * The AI's list of three levels of price (stage 10, part 19: `search_tours` without a budget and
   * not «дешевле»; pickByLevels); kept off by a budget of the request and by `cheaper`.
   */
  levels?: boolean;
  /**
   * Charters only (stage 10, part 34b: `search_tours.charter_only`): each supplier asked for the
   * tours of a charter of its night's calendar (`TOURS`), else for a row a hotel and tour; an offer
   * on a scheduled flight is dropped.
   */
  charterOnly?: boolean;
  /**
   * The airline the customer named (stage 10, part 34b: `search_tours.airline`, airlineAsked): the
   * tours whose name names it, their scheduled flights too. Stage 10, part 34c: the AI's search of
   * one hotel too (`find_hotel_tours`) — a row a date and tour, each checked by its tour.
   */
  airline?: string | null;
  /**
   * The customer asked for the offers without a meal (stage 10, part 42: `find_hotel_tours` with
   * `room_only`): the AI's search keeps them (dropsRoomOnly).
   */
  withRoomOnly?: boolean;
  /**
   * What the places of the children must be (stage 10, part 92: `search_tours.child_places`): the
   * AI's list offers only what holds the party so (fittingPool); none — the owner's rule.
   */
  childPlaces?: ChildPlaces;
  /**
   * The hotels the customer saw in the conversation (stage 10, part 93: «а ещё какие есть?» —
   * `search_tours.more_hotels`), by offerHotelKey: the AI's list is of the others only.
   */
  excludeHotels?: ReadonlySet<string>;
  /** What the panel's page asks besides the request (stage 10, part 45: PanelAsk). */
  panel?: PanelAsk;
  /**
   * An administrator searches (stage 10, part 83): the rows of the suppliers' answers are kept
   * with the search (`supplier_results`, `rows`) — they are read by the administrator alone, and a
   * manager's or the bot's search would carry up to 100 KB of them per supplier for nothing. A
   * search of the cache that has none is not reused for an administrator: it asks the suppliers.
   */
  withRows?: boolean;
}

/**
 * What the «Поиск туров» page asks besides the request (stage 10, part 45 — the owner, 2026-12-01:
 * «как поиск на tourvisor.ru»): `mealFrom` — the meal of this class and above («BB и лучше»: each
 * supplier asked for its meal groups of those classes, an offer of a lower class dropped; RO below
 * BB); `suppliers` — the codes ticked, the others not asked (none — every one); `more` — «Найти
 * больше туров»: the later pages of each window too (PANEL_MORE_PAGES requests beyond the
 * windows); `onSupplier` — told as each supplier answers, the page shows who has.
 */
export interface PanelAsk {
  mealFrom?: MealClass;
  suppliers?: readonly string[];
  more?: boolean;
  onSupplier?: (status: SearchSupplierStatus) => void;
}

/** The later pages «Найти больше туров» reads at most, beyond the windows (stage 10, part 45). */
export const PANEL_MORE_PAGES = 24;

/**
 * The pages of a window the search of the hotels named of the page reads at most (stage 10, part
 * 84 — the owner, 2026-12-10: «на компасе много вариантов а у нас только 1»): every variant of the
 * hotels, a hundred rows a page at Kompas; the pages beyond are told (`pagesUnread`), and the page
 * asks to narrow the dates.
 */
export const PANEL_HOTEL_PAGES = 3;

/**
 * The AI's search leaves out the offers without a meal (stage 10, part 42: dropRoomOnly — the
 * owner of 01.12.2026, «room only никогда не добавляем в подборку. только когда клиент просит»),
 * unless the customer asked for them: a meal of that class named (`RO`), or `withRoomOnly`. The
 * panel's search keeps every offer.
 */
export const dropsRoomOnly = (
  query: Pick<SearchQuery, 'meals'>,
  options: Pick<SearchOptions, 'forAi' | 'withRoomOnly'>,
): boolean => options.forAi === true && options.withRoomOnly !== true && !asksRoomOnly(query.meals);

/** What one request to a supplier ended with. */
interface RequestOutcome {
  offers: SupplierOffer[];
  /** Requests sent: 2 when a refused range was asked again narrower. */
  requests: number;
  narrowed: boolean;
  error?: SupplierErrorKind;
  /** The `timeout` was ours: the request waited for a free slot held by our other requests. */
  busy?: boolean;
  /** Asked once more after a timeout or the supplier unavailable (stage 10, part 33). */
  retried?: boolean;
  /**
   * The pages of the window as the supplier counts them (stage 10, part 34a): the last read
   * (`current`) of `total`; absent — it counts none, one page.
   */
  pages?: { current: number; total: number };
  /** The rows of its answers left out as unreadable (stage 10, part 83: RowTally). */
  unread?: readonly SupplierUnreadRow[];
  /** An answer had dynamic tours, not asked (stage 10, part 83: a `searchKey`). */
  dynamic?: boolean;
}

/**
 * What the request of the hotels of the agency's list of one window ended with (stage 10, part 2):
 * the offers of the hotels asked; its failure is no failure of the search.
 */
interface AgencyOutcome {
  offers: SupplierOffer[];
  error?: SupplierErrorKind;
}

/** What one supplier gave a search. */
/** What one supplier gave a search. */
interface SupplierOutcome {
  plan: SupplierPlan;
  requests: RequestOutcome[];
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a group at most. */
  agency: AgencyOutcome[];
  /**
   * The requests of the tours of a charter of the supplier's calendar (stage 10, part 34b), one a
   * group of windows at most: Kompas gives a hotel's cheapest row only, and its charter dearer than
   * a scheduled flight of the date is in no page of a window.
   */
  charters: AgencyOutcome[];
  /**
   * The days of departure its calendar gave the AI's search (stage 10, part 33: calendarDays); 0 —
   * none in the dates, asked once as a whole; absent — no calendar to go by, every day.
   */
  calendarDays?: number;
}

/** The bounds of a search that is not by days: requests, and requests at a time (before part 31). */
const MANAGER_MAX_REQUESTS = 6;
const MANAGER_CONCURRENCY = 2;

/**
 * The failures of a request of a window of the AI's search by days asked once more (stage 10, part
 * 33: of the 31 requests of Crystal Bay of 26.11, 5 timed out after waiting 0,4–0,7 s for a slot —
 * the supplier's own delay, while the other 26 answered within the limit at 8 at a time): no answer
 * in time, the supplier unavailable. A refusal (`bad_request`, `auth`) would be the same again.
 */
const RETRIED_ERRORS: ReadonlySet<SupplierErrorKind> = new Set(['timeout', 'unavailable']);

/** What a search asks its suppliers within (stage 10, part 31: #askPlans). */
interface PlanAsks {
  limit: number;
  concurrency: number;
  /** The days of a window, and the windows a slot of a supplier serves in turn. */
  windowDays: number;
  perSlot: number;
  /** The AI's search of a country: the windows of an occasion split by days too. */
  byDays: boolean;
  agencyAsked: boolean;
  newYear: boolean;
  occasion: DateWindow | undefined;
  hotelIds: Map<SupplierPlan, string[]>;
  deadline: AbortSignal;
  /** When no later page of a window starts any more (stage 10, part 34a: LATER_PAGES_SHARE). */
  pagesUntil: number;
  /** The flight the customer asked for (stage 10, part 34b); none — any. */
  flight: FlightAsk | undefined;
  /** «Найти больше туров» (stage 10, part 45): the later pages within PANEL_MORE_PAGES requests. */
  morePages: boolean;
  /**
   * The requests beyond the limit of the search the later pages of the hotels named may take
   * (stage 10, part 84): what `search.maxRequestsPerSearch` leaves above it; 0 — none beyond it.
   */
  hotelPages: number;
  /** Told as each supplier answers (stage 10, part 45: PanelAsk.onSupplier). */
  onSupplier: ((status: SearchSupplierStatus) => void) | undefined;
  /** The offer kept of the page's ask (stage 10, part 45: the meal of a class and above). */
  keep: ((record: OfferRecord) => boolean) | undefined;
}
/**
 * The search of tours (spec, section 6): checks the request against the catalogs, picks the
 * suppliers, splits the dates into windows within the limit of requests per search (no more
 * windows than a supplier takes at a time), asks every supplier at once (each request with its
 * supplier's time limit, all of them within SEARCH_DEADLINE_MS), asks again once over a narrower
 * range when a supplier says the range is too wide (the results are then partial: part of the
 * range was not searched), leaves a failing supplier out and marks the results partial, turns
 * the answers into offers with som prices, drops what cannot be sold or does not fit, sorts by
 * price and stores the search with every offer. A complete result is reused for the same request
 * for `search.cacheMinutes`. The AI's search asks each supplier, once a window answered, for the
 * hotels of the agency's list apart, within the limit of requests (stage 10, part 2: #askAgency).
 */
/** The rating of the AI's «top rated» hotels (part 5i): 8 out of 10, in tenths. */
export const PREFERRED_REVIEW_SCORE = SETTINGS['search.preferredScore'].default;
/**
 * The share of the search's deadline the request of the agency's hotels of a window may take
 * (stage 10, part 2): the window has answered — 7,5 s of 25 s (stage 10, part 40: 27 s of 90); a
 * later answer is a failure.
 */
export const AGENCY_WAIT_SHARE = 0.3;
/** The cheapest offers of a hotel the AI's list is picked from (stage 9, part 3). */
const AI_OFFERS_PER_HOTEL = 3;
/** The offers the AI's list is picked from at most: the cheapest of a search. */
const AI_CANDIDATES_MAX = 600;

/** A candidate of the AI's list: the offer it stands for and, studied, what the AI is told of it. */
interface AiCandidate extends PickCandidate {
  stored: StoredOffer;
  choice?: OfferChoice;
  /** Whether the variant studied holds the party (stage 10, part 92); none — not studied. */
  fit?: PartyFit;
}

/** A candidate of the AI's list (stage 9, part 7): the offer and the link of its hotel for the list. */
export type CandidateOffer = StoredOffer & { hotelLink: string | null };

/**
 * A hotel of a search the agency's list knows (stage 10, part 40: SearchService.agencyHotels): its
 * mark and its note; `pick` — it takes a place of the agency (not advised last, and not for adults
 * only from an age above the youngest child).
 */
export interface AgencyHotel {
  mark: PriorityHotelMark;
  note: string;
  pick: boolean;
}

/**
 * The candidates of the AI's list the model chooses from (stage 9, part 7): one offer of a hotel,
 * by price (`offers`); the code's list among them, by id — the list when the model does not choose
 * (`list`); those in any list and why (`required`); those taken only when nothing else is left and
 * why (`putBack`). What the AI reads of each — `picks`, `agencyNotes`, `choices` of the results.
 */
export interface AiCandidates {
  offers: CandidateOffer[];
  list: string[];
  required: Record<string, RequiredReason>;
  putBack: Record<string, PutBackReason>;
}

/**
 * The cheapest offer of a search beside an AI's list of the agency's hotels only (stage 10, part 2:
 * the model says there are cheaper ones and offers them): its price and resort, never its hotel —
 * it is not in the list.
 */
export interface CheapestOther {
  price: number;
  currency: string;
  priceKgs: number | null;
  resort: string;
}

/**
 * A direction of the country the customer chooses from before the AI's list (stage 10, part 3: a
 * city or a resort — the region of the towns of the suppliers' catalogs): its name for the
 * customer, its other names (in Latin, another supplier's: the model may pass any of them back),
 * its hotels, the price of its cheapest offer, the names of its tours (SAMO's) and the times of
 * the flights there of its offers.
 */
export interface AiDirection {
  name: string;
  otherNames: string[];
  hotels: number;
  price: number;
  currency: string;
  priceKgs: number | null;
  tours: string[];
  departureTimes: string[];
}

/** The cheapest trip back before the New Year beside a list over it (stage 10, part 3). */
export interface BeforeNewYear {
  price: number;
  currency: string;
  priceKgs: number | null;
  checkIn: string;
  nights: number;
}

/**
 * What the whole search has of the flights (stage 10, part 34b — the dialogue of 26.11: «в подборке
 * только регулярные рейсы» of a list of five while the search had charters): the hotels on a
 * charter; none — the days of the charters of the calendars beside the dates (charterDatesNear);
 * the flight asked and its hotels.
 */
export interface FlightsTold {
  charterHotels: number;
  charterDates?: string[];
  asked?: { name: string; hotels: number };
}

/** What the AI is told of what its list is made of (stage 10, part 3: AiSearchResults). */
interface ScopeTold {
  directions?: AiDirection[];
  directionUnknown?: true;
  direction?: string;
  newYearMissed?: true;
  beforeNewYear?: BeforeNewYear;
  /**
   * Stage 10, part 16 (`SearchOptions.occasion`): no trip holds it, the nearest are listed; the
   * cheapest trip without it, a tenth cheaper than the list at least; the other directions whose
   * trips hold it (the occasion missed in the one chosen).
   */
  occasionMissed?: true;
  outsideOccasion?: BeforeNewYear;
  occasionElsewhere?: AiDirection[];
  /** A direction of the rule of the meal had none of it: its offers of any meal (stage 10, part 4). */
  mealWidened?: true;
  /** The classes of meal of the rule the list is made by (stage 10, part 4). */
  defaultMeal?: MealClass[];
  /**
   * No hotel of the search holds the party (stage 10, part 92: fittingPool): no list; how many
   * hotels were looked at.
   */
  noFitting?: { hotels: number };
}

/**
 * The results of the AI's search with the candidates of its list (`SearchOptions.candidates`) and
 * the cheapest offer beside a list of the agency's hotels only (stage 10, part 2). Stage 10, part
 * 3: `directions` — no list, the customer chooses the direction first (`directionUnknown` — the
 * one passed is none of them); `direction` — the one the list is of; `newYearMissed` — asked for
 * the New Year, no trip holds it, the trips back before it are listed; `beforeNewYear` — the
 * cheapest trip back before it, a tenth cheaper than the list at least. Stage 10, part 4:
 * `defaultMeal` — the list is of the meal of the agency's rule (the customer named none);
 * `mealWidened` — a direction of the rule has none of it, its offers of any meal are listed.
 */
export type AiSearchResults = SearchResults &
  ScopeTold & {
    /**
     * The line of the beach of the hotel of an offer of the agency's list (stage 10, part 7), by the
     * offer's id, of `offers` and the candidates; only those known — absent when none is.
     */
    beachLines?: Record<string, number>;
    /**
     * The level of price of an offer of a list without a budget (stage 10, part 19), by the offer's
     * id, of `offers` and the candidates; absent when the list has no levels.
     */
    priceLevels?: Record<string, PriceLevel>;
    candidates?: AiCandidates;
    cheapestOther?: CheapestOther;
    /** What the whole search has of the flights (stage 10, part 34b); none — not read. */
    flights?: FlightsTold;
    /**
     * Every offer of the search is without a meal, the customer having asked for none (stage 10,
     * part 42: dropRoomOnly kept them): the tools tell it and show no list.
     */
    onlyRoomOnly?: true;
  };

/** A direction of the AI's search as the results give it (stage 10, part 3). */
export function aiDirectionOf<T extends { stored: StoredOffer }>(
  direction: Direction<T>,
): AiDirection {
  const cheapest = direction.cheapest.stored;
  const raws = direction.offers.map((offer) => readOfferRaw(offer.stored.raw));
  const times = raws.flatMap((raw) => raw.departureTimes ?? []);
  const tours = raws.flatMap((raw) =>
    raw.tour === undefined || raw.tour === '' ? [] : [raw.tour],
  );
  return {
    name: direction.name,
    otherNames: direction.names.filter((name) => name !== direction.name),
    hotels: direction.hotels,
    price: cheapest.price,
    currency: cheapest.currency,
    priceKgs: cheapest.priceKgs,
    tours: [...new Set(tours)],
    departureTimes: [...new Set(times)].sort().slice(0, 3),
  };
}

/** The other directions told where the trips hold an occasion missed (stage 10, part 16). */
export const OCCASION_ELSEWHERE = 3;

/** No trip holds what was asked: the New Year (stage 10, part 3) or an occasion (part 16). */
const missedOf = (asked: Pick<SearchOptions, 'occasion'>): ScopeTold =>
  asked.occasion === undefined ? { newYearMissed: true } : { occasionMissed: true };

/** The cheapest trip back before the New Year as the results give it (stage 10, part 3). */
export function beforeNewYearOf(offer: StoredOffer): BeforeNewYear {
  return {
    price: offer.price,
    currency: offer.currency,
    priceKgs: offer.priceKgs,
    checkIn: offer.checkIn,
    nights: offer.nights,
  };
}
/** What a search answers: the AI's results may have the candidates of its list (stage 9, part 7). */
export type AiSearchResponse = Exclude<SearchResponse, { kind: 'results' }> | AiSearchResults;

/** What SearchService.nearDates answers: a row a date, and the requests really made (none — the cache). */
export interface NearDatesResult {
  rows: NearestDate[];
  requests: number;
}

/** What SearchService.nearDates asks (stage 10, part 15). */
export interface NearDatesAsk {
  /** The days before and after the customer's dates (nearWindow); 0 — the customer's own. */
  days: number;
  nights: { from: number; to: number };
  /** The classes of the meal of the agency's rule of the list (the customer named none). */
  meals?: readonly MealClass[];
  direction?: string | null;
  destination?: string | null;
  /** The requests of the limit left to the search: the flights of its list (stage 10, part 6). */
  reserve?: number;
  /** The flight asked (stage 10, part 34b): the dates of its tours only. */
  flight?: FlightAsk;
}

/**
 * The `query_hash` of the AI's list of a family stored as a search (stage 9, part 6): of the search
 * it is picked from, under a mark of its own — no request of a customer has it, so the cache of
 * the search never gives a list for a search.
 */
export function aiListHash(searchId: string): string {
  return createHash('sha256')
    .update(JSON.stringify(['ai_list', searchId]))
    .digest('hex');
}

@Injectable()
export class SearchService {
  constructor(
    private readonly suppliers: SuppliersService,
    private readonly catalog: SearchCatalog,
    private readonly store: SearchStore,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(SearchService.name) private readonly logger: SearchLogger,
    // Null — the setting `search.deadlineSeconds` (stage 10, part 40); a test's number.
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number | null,
    @Inject(HotelMatches) private readonly hotels: Pick<HotelMatches, 'canonicalMany'>,
    @Inject(KompasPages) private readonly pages: Pick<KompasPages, 'rememberPages'>,
    @Inject(HotelLinks)
    private readonly links: Pick<HotelLinks, 'linksFor'> & Partial<Pick<HotelLinks, 'factsFor'>>,
    @Inject(PriorityHotels)
    private readonly priority: Pick<PriorityHotels, 'marksFor'> &
      Partial<Pick<PriorityHotels, 'hotelIdsFor'>>,
    @Inject(OfferStudy) private readonly study: Pick<OfferStudy, 'study'>,
  ) {}

  /** What empty searches were looked into (stage 10, part 9), by their request, for the cache. */
  readonly #looks = new Map<string, { at: number; look: EmptyLook }>();
  /** The length of each deadline of a search, by its signal: the shares of it (#shareOf). */
  readonly #deadlines = new WeakMap<AbortSignal, number>();

  /** The deadline of a search now: a test's, else the setting (stage 10, part 40). */
  async #deadlineMs(): Promise<number> {
    return this.deadlineMs ?? (await this.settings.get('search.deadlineSeconds')) * 1_000;
  }

  /** A signal that aborts `ms` from now; its length is kept for the shares of it. */
  #deadline(ms: number): AbortSignal {
    const signal = AbortSignal.timeout(ms);
    this.#deadlines.set(signal, ms);
    return signal;
  }

  /** `share` of the length of `deadline`, in ms (of the default, for a signal made elsewhere). */
  #shareOf(deadline: AbortSignal, share: number): number {
    return Math.round((this.#deadlines.get(deadline) ?? SEARCH_DEADLINE_MS) * share);
  }
  /** The searches by days of the process, one at a time (the queue of a supplier is shared). */
  readonly #byDaysSearches = new ConcurrencyLimit(1);

  /** What the near dates found (stage 10, part 15), by their request, for the cache. */
  readonly #nears = new Map<string, { at: number; rows: NearestDate[] }>();

  /** The lowest price of each date of the departure of a search (part 5i). */
  datePrices(searchId: string): Promise<{ checkIn: string; price: number; currency: string }[]> {
    return this.store.datePrices(searchId);
  }

  /**
   * The departure cities the suppliers switched on sell `country` from (stage 9, part 3): the AI's
   * search from another city when the customer's does not sell it.
   */
  async departuresTo(country: string): Promise<string[]> {
    return this.catalog.departuresTo(country, await this.suppliers.searchable());
  }

  /**
   * The countries of the suppliers switched on a place is in (stage 10, part 7: the AI searches the
   * country of a direction the model passed as the country): SearchCatalog.countriesOfPlace.
   */
  async countriesOfPlace(place: string): Promise<string[]> {
    return this.catalog.countriesOfPlace(
      await this.#placesSaid(place),
      await this.suppliers.searchable(),
    );
  }

  /**
   * A place said and the suppliers' names of it by `search.directionNames` (stage 10, part 12:
   * placesSaid — «Фукуок» is «Phu Quoc» of the catalogs).
   */
  async #placesSaid(said: string): Promise<string[]> {
    const names = await settingOf(this.settings, 'search.directionNames');
    return placesSaid(parseDirectionNames(names.names).names, said);
  }

  async search(query: SearchQuery, options: SearchOptions = {}): Promise<AiSearchResponse> {
    const started = performance.now();
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    if (query.checkIn.from < today) {
      throw new SearchQueryError([
        { path: ['checkIn', 'from'], code: 'too_small', message: 'The first date has passed' },
      ]);
    }
    if (query.checkIn.from > addDays(today, SEARCH_MAX_DAYS_AHEAD)) {
      throw new SearchQueryError([
        {
          path: ['checkIn', 'from'],
          code: 'too_big',
          message: 'The first date is more than 18 months ahead',
        },
      ]);
    }
    const pageSize = options.pageSize ?? SEARCH_PAGE_SIZE;
    // The AI's search asks for the hotels of the agency's list too (stage 10, part 2): a key of its
    // own in the cache — the panel's search of the same request, without them, is never reused for
    // it, nor it for the panel's.
    const agencyAsked = options.forAi === true && options.hotel === undefined;
    // Every variant of the hotels named (stage 10, part 84 — the owner, 2026-12-10: «на компасе
    // много вариантов а у нас только 1»): the page's search of the hotels of the form and «Найти
    // больше туров» of a hotel ask a row a tour, meal, placement, room and type of program of each
    // date, and read PANEL_HOTEL_PAGES of a window; a key of their own in the cache. The bot's
    // search of one hotel — its cheapest of each date, the first page, as before.
    const allVariants = options.hotel !== undefined && options.forAi !== true;
    // The AI's list «на Новый год» (stage 10, part 3): its windows, a key of its own.
    const newYear =
      agencyAsked && options.newYear === true && canSpanNewYear(query.checkIn, query.nights);
    // Any days the trip must hold (stage 10, part 16): their windows, a key of their own.
    const occasion =
      agencyAsked &&
      options.occasion !== undefined &&
      canHoldOccasion(query.checkIn, query.nights, options.occasion)
        ? options.occasion
        : undefined;
    // The towns of the direction chosen (stage 10, part 34a: the dialogue of 26.11 — «Пхукет»
    // asked of the whole of Thailand, the first page of a day the cheapest hundred hotels of
    // Pattaya and Bangkok): the AI's search asks the suppliers for them; read before the cache,
    // they are a part of its key — the search of the country is not that of the direction.
    // The flight the customer asked for (stage 10, part 34b): a key of its own. Of the AI's search
    // of one hotel too (part 34c: «а Wyndham Garden есть?» after Air Astana — the hotel of that
    // airline, a row a date and tour, not its cheapest row of another flight).
    const flight =
      options.forAi === true
        ? flightAskOf(options.charterOnly === true, options.airline)
        : undefined;
    const direction =
      agencyAsked && query.resorts.length === 0 ? (options.direction?.trim() ?? '') : '';
    const early =
      direction === ''
        ? undefined
        : await this.catalog.match(query, await this.suppliers.searchable());
    const towns =
      early?.kind === 'matched'
        ? await this.#directionTowns(direction, early.plans)
        : new Map<string, string[]>();
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
      occasion ?? newYear,
      townsKey(towns),
      flightKey(flight),
      // Without the offers of no meal (stage 10, part 42): a key of its own.
      dropsRoomOnly(query, options),
      // What the panel's page asks besides the request (stage 10, part 45); every variant of the
      // hotels named (stage 10, part 84).
      [...panelKey(options.panel), ...(allVariants ? ['all_variants'] : [])],
    );
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
    if (cacheMinutes > 0 && options.fresh !== true) {
      const earlier = await this.store.findReusable(hash, cacheMinutes * 60_000);
      // An administrator's search wants the rows; a search stored without them is asked anew.
      if (earlier && (options.withRows !== true || hasRows(earlier.supplierResults))) {
        return this.#results(earlier, true, pageSize, options);
      }
    }

    // The suppliers the page ticked (stage 10, part 45): the others are neither asked nor told.
    const ticked = options.panel?.suppliers;
    const match =
      early ??
      (await this.catalog.match(
        query,
        (await this.suppliers.searchable()).filter(
          ({ supplier }) =>
            ticked === undefined || ticked.length === 0 || ticked.includes(supplier.code),
        ),
      ));
    if (match.kind !== 'matched') return match;
    const mealFrom = query.meals.length === 0 ? options.panel?.mealFrom : undefined;
    if (mealFrom !== undefined) await this.#withMealFrom(match.plans, mealFrom);
    for (const plan of match.plans) {
      const ids = towns.get(plan.supplier.id);
      if (ids !== undefined) plan.resortIds = ids;
    }
    if (dropsRoomOnly(query, options)) await this.#withMealOnly(match.plans);
    const [limitSet, concurrencySet, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.supplierConcurrency'),
      this.settings.get('business.kgsRates'),
    ]);
    // A search of one hotel asks only the suppliers that have it, each for its own of it.
    const hotelIds = new Map<SupplierPlan, string[]>();
    const plans =
      options.hotel === undefined
        ? match.plans
        : match.plans.filter((plan) => {
            const own = options.hotel!.at.filter((at) => at.supplierId === plan.supplier.id);
            if (own.length === 0 || !plan.adapter.capabilities.has('hotelSearch')) return false;
            hotelIds.set(
              plan,
              own.map((at) => at.hotelExternalId),
            );
            return true;
          });
    const asked = plans.filter((plan) => plan.skipReason === undefined);
    if (allVariants) for (const plan of asked) plan.allVariants = true;
    // The AI's search of a country (stage 10, part 31): a request a day of departure
    // (`search.windowDays`) while the limit and the slots allow — a supplier answers a wider window
    // with its first days only; the panel's search and that of one hotel — windows of a week.
    const byDays = agencyAsked;
    // The defaults of requests (80) and of those at a time (8) are for the AI's search by days; the
    // manager's search and that of one hotel keep the old bounds: 6 requests, 2 at a time.
    const limit = byDays ? limitSet : Math.min(limitSet, MANAGER_MAX_REQUESTS);
    const concurrency = byDays ? concurrencySet : Math.min(concurrencySet, MANAGER_CONCURRENCY);
    const windowDays = byDays
      ? await settingOf(this.settings, 'search.windowDays')
      : SEARCH_WINDOW_DAYS;
    const deadlineMs = await this.#deadlineMs();
    // The requests sent once more (stage 10, part 40: SamoTransport), the answers cut after their
    // headers and the connections of the attempts (part 44), for `search done`.
    const tally: RequestTally = {
      hedges: 0,
      hedgesAnswered: 0,
      stalls: 0,
      newConnections: 0,
      reusedConnections: 0,
    };
    // Every supplier switched on is asked at once (stage 10, part 45 — the owner, 2026-12-01: «боту
    // тоже искать Вьетнам у обоих поставщиков»); the main supplier of a country of part 31 is gone.
    const poll = async (): Promise<{
      outcomes: SupplierOutcome[];
      found: { records: OfferRecord[]; kept: Map<string, number>; tallies: Map<string, RowTally> };
    }> => {
      const asks: PlanAsks = {
        limit,
        concurrency,
        windowDays,
        perSlot: byDays ? WINDOWS_PER_SLOT : 1,
        byDays,
        agencyAsked,
        newYear,
        occasion,
        hotelIds,
        deadline: this.#deadline(deadlineMs),
        pagesUntil: performance.now() + deadlineMs * LATER_PAGES_SHARE,
        flight,
        morePages: options.panel?.more === true && !byDays,
        hotelPages: allVariants ? Math.max(0, limitSet - limit) : 0,
        onSupplier: options.panel?.onSupplier,
        keep: mealFrom === undefined ? undefined : (record) => fitsMealFrom(record, mealFrom),
      };
      const outcomes = await this.#askPlans(asked, query, options, asks);
      return { outcomes, found: this.#recordsOf(outcomes, hotelIds, query, rates, asks.keep) };
    };
    // One search by days at a time in the process (stage 10, part 31): the queue of a supplier
    // (8 places) is shared by every search, and the wait for a place counts into the time of a
    // request — two months asked at once would lose the tails of their dates. The time of the
    // search starts when its turn comes.
    const tallied = () => tallyRequests(tally, poll);
    const { outcomes, found } = byDays ? await this.#byDaysSearches.run(tallied) : await tallied();
    const { records, kept, tallies } = found;
    // The hotel each offer stands for (stage 6, part 5c): its twin at Kompas, or itself; then the
    // twins of the same tour at the other supplier go — the cheapest of each stays.
    const canonical = await this.hotels.canonicalMany(
      records.map((record) => ({
        supplierId: record.supplierId,
        hotelExternalId: record.hotelExternalId,
      })),
    );
    for (const record of records) {
      const own = hotelKeyOf(record.supplierId, record.hotelExternalId);
      const twin = canonical.get(own);
      record.hotelKey =
        twin === undefined ? own : hotelKeyOf(twin.supplierId, twin.hotelExternalId);
    }
    // A charter before a scheduled flight (stage 10, part 31): of a hotel with a charter in the
    // window, the AI's search keeps no scheduled flight (the dates of one hotel — on that date).
    // Before the twins: a cheaper scheduled twin of the same date and room would drop the
    // charter, and then go itself.
    const { kept: chartered, dropped: regular } =
      options.forAi === true
        ? dropRegularBesideCharter(records, options.hotel !== undefined)
        : { kept: records, dropped: 0 };
    // Without the offers of no meal (stage 10, part 42): the AI's search leaves them out, unless
    // the customer asked for them or there is nothing else.
    const meals = dropsRoomOnly(query, options)
      ? dropRoomOnly(chartered)
      : { kept: chartered, dropped: 0, only: false };
    // The twins of the same tour at the other supplier (stage 6, part 5c) go from the AI's search;
    // the panel's page shows the variants of every supplier side by side (stage 10, part 45).
    const { kept: offersKept, dropped: twins } =
      options.forAi === true ? dropTwinOffers(meals.kept) : { kept: meals.kept, dropped: 0 };
    // The pages of the hotels at Kompas, from its prices (stage 6, part 5c); nothing stops a search.
    const pagesSupplier = asked.find((plan) => plan.supplier.code === HOTEL_PAGES_SUPPLIER);
    if (pagesSupplier !== undefined) {
      try {
        await this.pages.rememberPages(offersKept, pagesSupplier.supplier.id);
      } catch (error) {
        this.logger.warn({ err: error }, 'the pages of the hotels were not remembered');
      }
    }
    const withoutRate = [
      ...new Set(
        records.filter((record) => record.fxRate === null).map((record) => record.currency),
      ),
    ];
    if (withoutRate.length > 0) {
      this.logger.warn(
        { currencies: withoutRate },
        'no som rate for a currency of the offers: they are kept without a som price',
      );
    }

    const statuses = [
      ...plans.map((one) => {
        const outcome = outcomes.find((found) => found.plan === one);
        const status = statusOf(one, outcome, kept.get(one.supplier.id) ?? 0);
        // The pages of the hotels named left unread (stage 10, part 84): the page says so.
        return allVariants && outcome !== undefined ? withPagesUnread(status, outcome) : status;
      }),
      // A supplier that does not sell the country from the city (stage 10, part 45): «туров нет»
      // of the panel, nothing to the AI (not asked); a search of one hotel asks only its own.
      ...(options.hotel === undefined ? (match.unsold ?? []).map(unsoldStatus) : []),
    ];
    const partial = statuses.some(
      (status) =>
        status.outcome === 'partial' ||
        status.outcome === 'failed' ||
        status.skipReason === 'request_cap',
    );
    // The requests of the agency's hotels, in numbers (stage 10, part 2): their failures are no
    // supplier's outcome.
    const agencyLog = outcomes
      .filter((outcome) => outcome.agency.length > 0)
      .map((outcome) => ({
        supplier: outcome.plan.supplier.code,
        requests: outcome.agency.length,
        offers: outcome.agency.reduce((sum, one) => sum + one.offers.length, 0),
        failed: outcome.agency.filter((one) => one.error !== undefined).length,
      }));
    // The requests of the tours of a charter, in numbers (stage 10, part 34b).
    const charterLog = outcomes
      .filter((outcome) => outcome.charters.length > 0)
      .map((outcome) => ({
        supplier: outcome.plan.supplier.code,
        requests: outcome.charters.length,
        offers: outcome.charters.reduce((sum, one) => sum + one.offers.length, 0),
        failed: outcome.charters.filter((one) => one.error !== undefined).length,
      }));
    // The days of departure the calendar gave each supplier, and the windows asked again (stage 10,
    // part 33).
    const calendarLog = outcomes.flatMap((outcome) =>
      outcome.calendarDays === undefined
        ? []
        : [{ supplier: outcome.plan.supplier.code, days: outcome.calendarDays }],
    );
    const retried = outcomes.reduce(
      (sum, outcome) => sum + outcome.requests.filter((request) => request.retried === true).length,
      0,
    );
    const search = await this.store.save({
      ...(options.managerId === undefined ? {} : { managerId: options.managerId }),
      ...(options.conversationId === undefined ? {} : { conversationId: options.conversationId }),
      query,
      queryHash: hash,
      partial,
      // What each supplier's answers held (stage 10, part 83): an administrator's search of the
      // page keeps it with its statuses; a manager's and the AI's — not.
      supplierResults:
        options.withRows === true && options.forAi !== true
          ? withRows(statuses, tallies)
          : statuses,
      durationMs: Math.round(performance.now() - started),
      offers: offersKept,
    });
    this.logger.info(
      {
        searchId: search.id,
        durationMs: search.durationMs,
        partial,
        offers: offersKept.length,
        twins,
        ...(regular === 0 ? {} : { regular }),
        // The offers without a meal left out, or kept as all there is (stage 10, part 42).
        ...(meals.dropped === 0 ? {} : { roomOnly: meals.dropped }),
        ...(meals.only ? { onlyRoomOnly: true } : {}),
        suppliers: statuses.map((status) => ({
          supplier: status.supplier,
          outcome: status.outcome,
          requests: status.requests,
          error: status.error,
          busy: status.busy,
        })),
        ...(agencyLog.length === 0 ? {} : { agency: agencyLog }),
        ...(calendarLog.length === 0 ? {} : { calendar: calendarLog }),
        ...(retried === 0 ? {} : { retried }),
        // The requests sent once more, and those answered so (stage 10, part 40).
        ...(tally.hedges === 0
          ? {}
          : { hedges: tally.hedges, hedgesAnswered: tally.hedgesAnswered }),
        // The answers cut after their headers and sent again, and the attempts over a new
        // connection and over a kept one (stage 10, part 44).
        ...(tally.stalls === 0 ? {} : { stalls: tally.stalls }),
        ...(tally.newConnections + tally.reusedConnections === 0
          ? {}
          : { connections: { new: tally.newConnections, reused: tally.reusedConnections } }),
        // The towns of the direction asked of the suppliers (stage 10, part 34a).
        ...(towns.size === 0 ? {} : { towns: [...towns.values()].flat().length }),
        // The flight asked, the requests of the charters (stage 10, part 34b).
        ...(flight === undefined ? {} : { flight: flightKey(flight) }),
        ...(charterLog.length === 0 ? {} : { charters: charterLog }),
        // The pages of the windows read and left unread, by supplier (stage 10, part 34a).
        // Of the hotels named of the page too (stage 10, part 84).
        ...(byDays || allVariants ? { pages: outcomes.map(pagesOf) } : {}),
      },
      'search done',
    );
    return this.#results(search, false, pageSize, options);
  }

  /**
   * Why the AI's search `query` found nothing, and the nearest departures with seats (stage 10, part
   * 9: empty-look.ts). Asked only of the suppliers that answered the search without a failure
   * (`searched` — its statuses), within what is left of its limit of requests, at once and for
   * EMPTY_LOOK_MS at most: the same request with the tours whose flight is full (`withoutSeats`,
   * SAMO `FREIGHT=0`) — the dates of those, with the stars and the budget of the search, whose
   * flight has no seats; then the window of the nearest dates (nearestWindow) — the cheapest of each
   * date that can be sold, the nearest three. A supplier first, its full flights before its window.
   * A request failed, refused or not sent tells nothing. Kept for `search.cacheMinutes`, as a
   * search is, unless a request failed.
   */
  async emptyLook(
    query: SearchQuery,
    searched: readonly SearchSupplierStatus[],
    place: { direction?: string | null; destination?: string | null } = {},
  ): Promise<EmptyLook> {
    const none: EmptyLook = { noSeats: [], nearest: [] };
    const [limit, cacheMinutes, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.cacheMinutes'),
      this.settings.get('business.kgsRates'),
    ]);
    const placeKey = placeKeyOf(place);
    const key = queryHash(query) + (placeKey === '' ? '' : `|${placeKey}`);
    const now = Date.now();
    for (const [old, kept] of this.#looks) {
      if (now - kept.at >= cacheMinutes * 60_000) this.#looks.delete(old);
    }
    const kept = this.#looks.get(key);
    if (kept !== undefined) return kept.look;
    const answered = new Set(
      searched.filter((one) => one.outcome === 'ok').map((one) => one.supplier),
    );
    let spare = limit - searched.reduce((sum, one) => sum + one.requests, 0);
    if (answered.size === 0 || spare <= 0) return none;
    const match = await this.catalog.match(query, await this.suppliers.searchable());
    if (match.kind !== 'matched') return none;
    const towns = await this.#townsOf(query, place, match.plans);
    if (towns === null) return none;
    if (!asksRoomOnly(query.meals)) await this.#withMealOnly(match.plans);
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const near = nearestWindow(query.checkIn, today, addDays(today, SEARCH_MAX_DAYS_AHEAD));
    const chunks = near === undefined ? [] : windowChunks(near);
    const deadline = AbortSignal.timeout(Math.min(await this.#deadlineMs(), EMPTY_LOOK_MS));
    const asks: Promise<{
      plan: SupplierPlan;
      full: boolean;
      offers: SupplierOffer[];
      failed: boolean;
    }>[] = [];
    const ask = (plan: SupplierPlan, range: RequestRange, full: boolean) => {
      spare -= 1;
      asks.push(
        this.#request(plan, query, range, deadline, undefined, false, full, !full).then((got) => ({
          plan,
          full,
          offers: got.offers,
          failed: got.error !== undefined,
        })),
      );
    };
    for (const found of match.plans) {
      if (found.skipReason !== undefined || !answered.has(found.supplier.code)) continue;
      let plan = found;
      if (towns !== undefined) {
        const ids = towns.get(found.supplier.id);
        if (ids === undefined) continue;
        plan = { ...found, resortIds: ids };
      }
      if (spare > 0) ask(plan, { checkIn: query.checkIn, nights: query.nights }, true);
      // The window by date, in ranges of a supplier's limit, the latest first.
      for (const chunk of chunks) {
        if (spare > 0) ask(plan, { checkIn: chunk, nights: query.nights }, false);
      }
    }
    const answers = await Promise.all(asks);
    const full: SupplierOffer[] = [];
    const sellable: OfferRecord[] = [];
    for (const answer of answers) {
      for (const offer of answer.offers) {
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        // The offers of no meal are not the customer's, unless asked (stage 10, part 42).
        if (!asksRoomOnly(query.meals) && isRoomOnly(record)) continue;
        if (answer.full) {
          // The stars and the budget of the search; the flight is what is looked at.
          const seated = { ...offer, flightThere: 'yes', flightBack: 'yes' } as const;
          if (keepsOffer(seated, record, query, rates)) full.push(offer);
        } else if (keepsOffer(offer, record, query, rates)) {
          sellable.push(record);
        }
      }
    }
    sellable.sort(compareOffers);
    const rows: NearestDate[] = sellable.map((record) => ({
      checkIn: record.checkIn,
      nights: record.nights,
      price: record.price,
      currency: record.currency,
      priceKgs: record.priceKgs ?? null,
    }));
    const look: EmptyLook = {
      noSeats: noSeatDates(full),
      nearest: nearestDates(rows, query.checkIn),
    };
    const failed = answers.filter((one) => one.failed).length;
    this.logger.info(
      {
        requests: answers.length,
        failed,
        noSeats: look.noSeats,
        nearest: look.nearest.map((one) => one.checkIn),
      },
      'empty search looked into',
    );
    if (cacheMinutes > 0 && failed === 0 && answers.length > 0) {
      this.#looks.set(key, { at: now, look });
    }
    return look;
  }

  /**
   * The towns of the direction chosen (a filter after the search): the requests are of its towns
   * only (stage 10, part 9). Null — a direction whose towns are not known: nothing is looked into;
   * a destination only narrows when its towns are known; undefined — any town.
   */
  async #townsOf(
    query: SearchQuery,
    place: { direction?: string | null; destination?: string | null },
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]> | null | undefined> {
    const placeKey = placeKeyOf(place);
    if (placeKey === '' || query.resorts.length > 0) return undefined;
    const towns = await this.catalog.resortsOfPlace(await this.#placesSaid(placeKey), [...plans]);
    if (towns.size > 0) return towns;
    return (place.direction?.trim() ?? '') !== '' ? null : undefined;
  }

  /**
   * The towns of the direction chosen the AI's search asks each supplier for (stage 10, part 34a:
   * SearchCatalog.directionResorts of the names of `direction`, placesSaid), by the supplier's id.
   * Unread — none: the whole country is asked, as before.
   */
  async #directionTowns(
    direction: string,
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    try {
      return await this.catalog.directionResorts(await this.#placesSaid(direction), plans);
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the towns of the direction were not read: the whole country is asked',
      );
      return new Map();
    }
  }

  /**
   * What the whole search has of the flights (stage 10, part 34b — the dialogue of 26.11: «в
   * подборке только регулярные рейсы» of a list of five while the search had charters): the hotels
   * on a charter and of the flight asked (SearchStore.tourGroups, flightsOfGroups); none on a
   * charter — the days of the charters of the night's calendars of the direction beside the dates
   * (charterDatesNear, no request). Unread — nothing is told.
   */
  async #flightsTold(search: Search, options: SearchOptions): Promise<FlightsTold | undefined> {
    const flight = flightAskOf(options.charterOnly === true, options.airline);
    try {
      const counted = flightsOfGroups(await this.store.tourGroups(search.id), flight);
      const told: FlightsTold = {
        charterHotels: counted.charterHotels,
        ...(flight === undefined
          ? {}
          : { asked: { name: flightName(flight), hotels: counted.askedHotels ?? 0 } }),
      };
      if (counted.charterHotels > 0) return told;
      const match = await this.catalog.match(search.query, await this.suppliers.searchable());
      if (match.kind !== 'matched') return told;
      const now = new Date();
      const calendars = await this.#calendarsOf(match.plans);
      const days = charterDatesNear(
        [...calendars.values()].flatMap((calendar) => freshBlockDates(calendar, now)),
        search.query.checkIn,
        dateIn(SEARCH_TIME_ZONE, now),
      );
      return days.length === 0 ? told : { ...told, charterDates: days };
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the flights of the search were not read: nothing is told of them',
      );
      return undefined;
    }
  }

  /**
   * The meal of `from` and above (stage 10, part 45: «BB и лучше»): each supplier asked for its
   * meal groups of those classes; one with none of them is not asked (`meals`).
   */
  async #withMealFrom(plans: SupplierPlan[], from: MealClass): Promise<void> {
    const ids = await this.catalog.mealIdsOfClasses(mealClassesFrom(from), plans);
    for (const plan of plans) {
      const own = ids.get(plan.supplier.id);
      if (own !== undefined && own.length > 0) plan.mealIds = own;
      else plan.skipReason ??= 'meals';
    }
  }

  /**
   * The meals of a class other than `room_only` asked of each supplier itself (stage 10, part 42):
   * SAMO answers the cheapest row of a hotel (of a date) only, and a row without a meal would hide
   * the hotel's breakfast — the hotel lost, or «only room only» told of it. A plan with meals asked
   * keeps them.
   */
  async #withMealOnly(plans: SupplierPlan[]): Promise<void> {
    const ids = await this.catalog.mealIdsWithMeal(plans);
    for (const plan of plans) {
      const own = ids.get(plan.supplier.id);
      if (plan.mealIds.length === 0 && own !== undefined && own.length > 0) plan.mealIds = own;
    }
  }

  /**
   * The cheapest price of each date of departure near the AI's search `query` (stage 10, part 15:
   * near-dates.ts): ONE request of each supplier that answered the search without a failure
   * (`searched` — its statuses), by date (SAMO `PARTITION_PRICE=128`), over the window of
   * nearWindow (`ask.days` around the customer's dates), the nights `ask.nights`, the stars, the
   * budget and the party of the search, the meals named or else the supplier's meal groups of
   * `ask.meals`, the towns of the direction (#townsOf); within what is left of the limit of
   * requests but `ask.reserve`, at once and for NEAR_DATES_MS at most. A flight without seats is
   * not asked for (`FREIGHT=1`), what cannot be sold is dropped; a row a date — its cheapest, the
   * dates in order, with the requests made (none from the cache). Undefined — nothing was asked, or every request failed. Kept for
   * `search.cacheMinutes`, unless a request failed.
   */
  async nearDates(
    query: SearchQuery,
    searched: readonly SearchSupplierStatus[],
    ask: NearDatesAsk,
  ): Promise<NearDatesResult | undefined> {
    const [limit, cacheMinutes, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.cacheMinutes'),
      this.settings.get('business.kgsRates'),
    ]);
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const window = nearWindow(
      query.checkIn,
      ask.days,
      today,
      addDays(today, SEARCH_MAX_DAYS_AHEAD),
    );
    if (window.from > window.to) return undefined;
    const range: RequestRange = { checkIn: window, nights: ask.nights };
    const meals = query.meals.length === 0 ? [...(ask.meals ?? [])].sort() : [];
    const key = [
      queryHash({ ...query, checkIn: window, nights: ask.nights }),
      'near',
      meals.join(','),
      placeKeyOf(ask),
      flightKey(ask.flight).join(','),
      // Whether the offers of no meal are left out at the supplier (stage 10, part 42): a key of its own.
      asksRoomOnly(query.meals) ? 'ro' : 'meal',
    ].join('|');
    const now = Date.now();
    for (const [old, kept] of this.#nears) {
      if (now - kept.at >= cacheMinutes * 60_000) this.#nears.delete(old);
    }
    const kept = this.#nears.get(key);
    if (kept !== undefined) return { rows: kept.rows, requests: 0 };
    const answered = new Set(
      searched.filter((one) => one.outcome === 'ok').map((one) => one.supplier),
    );
    let spare = limit - searched.reduce((sum, one) => sum + one.requests, 0) - (ask.reserve ?? 0);
    if (answered.size === 0 || spare <= 0) return undefined;
    const match = await this.catalog.match(query, await this.suppliers.searchable());
    if (match.kind !== 'matched') return undefined;
    const towns = await this.#townsOf(query, ask, match.plans);
    if (towns === null) return undefined;
    const mealIds =
      meals.length === 0 ? undefined : await this.catalog.mealIdsOfClasses(meals, match.plans);
    if (mealIds === undefined && !asksRoomOnly(query.meals)) await this.#withMealOnly(match.plans);
    // The flight asked (stage 10, part 34b): the tours of it of the night's calendars.
    const calendars =
      ask.flight === undefined
        ? new Map<string, DepartureCalendar>()
        : await this.#calendarsOf(match.plans);
    const readAt = new Date();
    const deadline = AbortSignal.timeout(Math.min(await this.#deadlineMs(), NEAR_DATES_MS));
    const asks: Promise<{ plan: SupplierPlan; offers: SupplierOffer[]; failed: boolean }>[] = [];
    for (const found of match.plans) {
      if (found.skipReason !== undefined || !answered.has(found.supplier.code)) continue;
      if (spare <= 0) break;
      let plan = found;
      if (towns !== undefined) {
        const ids = towns.get(found.supplier.id);
        if (ids === undefined) continue;
        plan = { ...plan, resortIds: ids };
      }
      if (mealIds !== undefined) {
        // A supplier without the meal of the rule: its dates would be of another meal.
        const ids = mealIds.get(found.supplier.id);
        if (ids === undefined || ids.length === 0) continue;
        plan = { ...plan, mealIds: ids };
      }
      if (ask.flight !== undefined) {
        // The tours of the flight asked (stage 10, part 34b); none known — a row a date and tour;
        // known and none of the flight — the supplier has none of it.
        const tours = freshTours(calendars.get(found.supplier.id), readAt);
        const ids = tours === undefined ? undefined : askedTourIds(tours, ask.flight);
        if (ids !== undefined && ids.length === 0) continue;
        // A charter asked: a row a hotel and tour too — the cheapest row of a hotel may be a tour
        // of the tours asked that flies scheduled (`regularFlight`), and then its charter is lost.
        plan =
          ids === undefined
            ? { ...plan, byTour: true }
            : { ...plan, tourIds: ids, ...(ask.flight.charter ? { byTour: true } : {}) };
      }
      spare -= 1;
      asks.push(
        this.#request(plan, query, range, deadline, undefined, false, false, true).then((got) => ({
          plan,
          offers: got.offers,
          failed: got.error !== undefined,
        })),
      );
    }
    if (asks.length === 0) return undefined;
    const answers = await Promise.all(asks);
    const failed = answers.filter((one) => one.failed).length;
    const sellable: OfferRecord[] = [];
    // The near dates are the AI's (stage 10, part 42): without the offers of no meal, unless asked.
    const withoutMeal = !asksRoomOnly(query.meals);
    for (const answer of answers) {
      for (const offer of answer.offers) {
        // The flight asked (stage 10, part 34b): each row checked by its tour.
        if (ask.flight !== undefined && !detailsFit(offer.details, ask.flight)) continue;
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (withoutMeal && isRoomOnly(record)) continue;
        if (keepsOffer(offer, record, query, rates)) sellable.push(record);
      }
    }
    sellable.sort(compareOffers);
    const best = new Map<string, NearestDate>();
    for (const record of sellable) {
      if (record.checkIn < window.from || record.checkIn > window.to) continue;
      if (best.has(record.checkIn)) continue;
      best.set(record.checkIn, {
        checkIn: record.checkIn,
        nights: record.nights,
        price: record.price,
        currency: record.currency,
        priceKgs: record.priceKgs ?? null,
      });
    }
    const rows = [...best.values()].sort((one, other) => (one.checkIn < other.checkIn ? -1 : 1));
    this.logger.info(
      { requests: answers.length, failed, window, nights: ask.nights, dates: rows.length },
      'near dates looked into',
    );
    if (failed === answers.length) return undefined;
    if (cacheMinutes > 0 && failed === 0) this.#nears.set(key, { at: now, rows });
    return { rows, requests: answers.length };
  }

  /** Page `page` of a search's offers; undefined when there is no such search. */
  async offersPage(searchId: string, page: number): Promise<SearchOffersResponse | undefined> {
    const search = await this.store.findSearch(searchId);
    if (!search) return undefined;
    const offers = await this.store.page(search.id, page, SEARCH_PAGE_SIZE);
    const links = await this.links.linksFor(offers);
    return {
      searchId: search.id,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: search.resultCount,
      offers: offers.map((offer) =>
        toOfferSummary(
          offer,
          links.get(offer.id)?.hotel ?? null,
          links.get(offer.id)?.tour ?? null,
        ),
      ),
    };
  }

  /**
   * The first `limit` offers of a search by their rank, cheapest first (stage 10, part 13: the rooms
   * of a company are put together from the searches of their parties). With `scope` (the direction,
   * the destination, the New Year the customer asked) the offers are those of the list of the AI
   * (#scopeOf: the same direction, trips over the holiday, the meal of the agency's rule); a
   * question of directions or a search gone — the offers as they are.
   */
  async searchOffers(
    searchId: string,
    limit: number,
    scope?: Pick<SearchOptions, 'direction' | 'destination' | 'newYear' | 'occasion'>,
  ): Promise<StoredOffer[]> {
    const offers = await this.store.page(searchId, 1, limit);
    if (scope === undefined || offers.length === 0) return offers;
    const search = await this.store.findSearch(searchId);
    if (search === undefined) return offers;
    const inSom = offers.some((offer) => offer.priceKgs !== null);
    const { scope: scoped } = await this.#scopeOf(
      search,
      offers,
      (stored) => ({
        stored,
        hotel: stored.hotelKey ?? `${stored.supplierId}:${stored.hotelExternalId}`,
        price: inSom ? (stored.priceKgs ?? Number.MAX_SAFE_INTEGER) : stored.price,
      }),
      scope,
    );
    return scoped.kind === 'offers' ? scoped.offers : offers;
  }

  /**
   * The AI's list (stage 9, part 7) as the offers of one search, in this order — what the
   * conversation numbers (ConversationOffers places a list by the offers of one search): the code's
   * list of the search `searchId` (`own` false, every offer its own) as it is; else stored as a
   * search of its own (#storedList, aiListHash): the model's choice — never merged with the code's
   * list of the same search in the conversation's numbers — and a family's list with variants of
   * the searches of their hotels. A search gone (cleaned up) — the offers as they are.
   */
  async aiList(
    searchId: string,
    offers: readonly StoredOffer[],
    options: { conversationId?: string; own: boolean },
  ): Promise<StoredOffer[]> {
    if (!options.own && offers.every((offer) => offer.searchId === searchId)) return [...offers];
    const search = await this.store.findSearch(searchId);
    if (search === undefined) return [...offers];
    return this.#storedList(search, offers, options.conversationId, performance.now());
  }

  /**
   * The offers of `ids` as stored (stage 10, part 42: the variants the search of a room of a family
   * studied — `choices` of its list — for the rooms to be put together of them too).
   */
  async offersByIds(ids: readonly string[]): Promise<StoredOffer[]> {
    return this.store.offersByIds(ids);
  }

  /**
   * The agency's hotels of the search `searchId`, by their hotel keys (stage 10, part 40 — Phu
   * Quoc in two rooms, 30.11: none of the agency's hotels in the list of the rooms, though seven had
   * both): what the agency's list says of every hotel of the search, as the AI's list reads it
   * (#aiPage) — not of the hotels of a list, which holds 8 and, a family's, is stored under ids of
   * its own. `youngestChild` — of the whole company: a hotel for adults only above it takes no place.
   * Unread, or no search — none.
   */
  async agencyHotels(
    searchId: string,
    youngestChild: number | null,
  ): Promise<Map<string, AgencyHotel>> {
    const hotels = new Map<string, AgencyHotel>();
    const search = await this.store.findSearch(searchId);
    if (search === undefined) return hotels;
    let marks: Map<string, PriorityHit>;
    try {
      marks = await this.priority.marksFor(
        search.query.country,
        await this.store.hotelNames(searchId),
      );
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the agency hotels were not read: the list goes without them',
      );
      return hotels;
    }
    for (const [key, hit] of marks) {
      const adultsOnly =
        youngestChild !== null && hit.adultsOnlyFrom !== null && youngestChild < hit.adultsOnlyFrom;
      hotels.set(key, { mark: hit.mark, note: hit.note, pick: hit.mark !== 'last' && !adultsOnly });
    }
    return hotels;
  }

  /**
   * The suppliers `plans` asked at once within `asks.limit` requests (stage 10, part 31: the main
   * supplier of the country first, the others after it): the windows of the dates by planRequests
   * (of an occasion — occasionWindows, of the AI's search split by days, splitWindows), each
   * supplier as #askSupplier asks it. The AI's search by days (stage 10, part 33): each supplier
   * the days of departure of its night's calendar only (calendarDays, departureWindows) — those
   * windows when the calendar tells nothing; the dates once as a whole when it has none of them.
   */
  async #askPlans(
    plans: readonly SupplierPlan[],
    query: SearchQuery,
    options: SearchOptions,
    asks: PlanAsks,
  ): Promise<SupplierOutcome[]> {
    const { limit, concurrency, windowDays, perSlot } = asks;
    const share = planRequests(
      query.checkIn,
      plans.length,
      limit,
      concurrency,
      windowDays,
      perSlot,
    );
    // The windows of an occasion (stage 10, part 16; the New Year's — as in part 3: every stay of
    // the fewest nights, before it at most).
    const planned =
      options.hotel !== undefined
        ? undefined
        : asks.occasion !== undefined
          ? occasionWindows(query.checkIn, query.nights, asks.occasion, share.windows)
          : asks.newYear
            ? occasionWindows(
                query.checkIn,
                { from: query.nights.from, to: query.nights.from },
                newYearDays(query.checkIn.from),
                Math.min(share.windows, 2),
              )
            : undefined;
    const given = options.hotel?.windows ?? planned?.windows;
    // The windows of an occasion of the AI's search by days too (stage 10, part 31).
    const most = Math.max(
      1,
      Math.min(Math.floor(limit / Math.max(1, plans.length)), concurrency * perSlot),
    );
    const windows =
      given === undefined
        ? splitDates(query.checkIn, share.windows)
        : planned !== undefined && asks.byDays
          ? splitWindows(given, windowDays, most)
          : [...given];
    // Over the occasion the agency's hotels are asked from the window of its departures only (stage
    // 10, part 3): the spare requests are not spent on the departures back before it.
    // Nor from the window after the departures that hold it: no trip of it holds the occasion.
    const agencyDates = planned === undefined ? undefined : planned.held;
    const searched = plans.slice(0, share.suppliers);
    // Read while the windows are asked: the request of the agency's hotels waits for its windows.
    const agencyIds = asks.agencyAsked ? this.#agencyIds(query, searched) : undefined;
    // The days of departure of each supplier's calendar (stage 10, part 33): the AI's search by days
    // asks those only; a supplier whose calendar tells nothing — the windows above, every day.
    const calendars = asks.byDays
      ? await this.#calendarsOf(searched)
      : new Map<string, DepartureCalendar>();
    const ranges = given ?? [query.checkIn];
    const now = new Date();
    const own = searched.map((plan) => {
      const calendar = calendars.get(plan.supplier.id);
      // The tours of the night's calendar (stage 10, part 34b): of the flight asked — the supplier
      // is asked for them only (`TOURS`); not known — for a row a hotel and tour; known and none of
      // the flight — the dates once as a whole, a row a hotel and tour (a tour put on sale since the
      // night is not missed). No flight asked — the tours of a charter beside the windows.
      const tours = freshTours(calendar, now);
      const flightTours =
        asks.flight === undefined || tours === undefined
          ? undefined
          : askedTourIds(tours, asks.flight);
      if (asks.flight !== undefined) {
        plan.flight = asks.flight;
        if (flightTours !== undefined && flightTours.length > 0) {
          plan.tourIds = flightTours;
          // A charter asked: a row a hotel and tour too (see nearDates).
          if (asks.flight.charter) plan.byTour = true;
        } else plan.byTour = true;
      }
      if (flightTours !== undefined && flightTours.length === 0) {
        return { windows: [...ranges], days: undefined, charters: undefined };
      }
      const charterIds =
        asks.flight === undefined && asks.byDays && tours !== undefined
          ? charterTourIds(tours)
          : undefined;
      const charters =
        charterIds === undefined
          ? undefined
          : { ids: charterIds, dates: freshBlockDates(calendar, now) };
      const days =
        asks.byDays && ranges.length > 0 ? calendarDays(spanOf(ranges), calendar, now) : undefined;
      if (days === undefined) return { windows, days, charters };
      const found = departureWindows(ranges, days, windowDays, most);
      // The calendar knows the dates and has no departure in them: they are asked once as a whole
      // (the windows of an occasion as they are) — a tour put on sale since the night is not missed.
      return { windows: found.length > 0 ? found : [...ranges], days, charters };
    });
    const windowsAsked = own.reduce((sum, one) => sum + one.windows.length, 0);
    const spare = {
      left:
        Math.max(0, limit - windowsAsked) +
        (asks.morePages ? PANEL_MORE_PAGES : 0) +
        // The later pages of the hotels named (stage 10, part 84): PANEL_HOTEL_PAGES - 1 of a window
        // and one request of the cheapest of each hotel and date.
        Math.min(asks.hotelPages, windowsAsked * PANEL_HOTEL_PAGES),
    };
    return Promise.all(
      searched.map(async (one, at) => {
        const outcome = await this.#askSupplier(
          one,
          query,
          own[at]!.windows,
          spare,
          asks.deadline,
          asks.hotelIds.get(one),
          agencyIds?.then((ids) => ids.get(one.supplier.id)),
          agencyDates,
          asks.byDays,
          asks.byDays || asks.morePages
            ? { most: asks.concurrency, until: asks.pagesUntil }
            : undefined,
          own[at]!.charters,
          one.allVariants === true ? asks.pagesUntil : undefined,
        );
        // The page shows who has answered while the search runs (stage 10, part 45).
        asks.onSupplier?.(statusOf(one, outcome, offersOf(outcome)));
        const days = own[at]!.days;
        return days === undefined ? outcome : { ...outcome, calendarDays: days.length };
      }),
    );
  }

  /**
   * The offers of the outcomes of a search it keeps (toOfferRecord, keepsOffer; of a search of one
   * hotel only its own), cheapest first, and how many of each supplier; what each supplier's
   * answers held, by its code (stage 10, part 83: RowTally — the rows, those kept, those dropped
   * and why, by the same checks in the same order).
   */
  #recordsOf(
    outcomes: readonly SupplierOutcome[],
    hotelIds: ReadonlyMap<SupplierPlan, string[]>,
    query: SearchQuery,
    rates: KgsRates,
    keep?: (record: OfferRecord) => boolean,
  ): { records: OfferRecord[]; kept: Map<string, number>; tallies: Map<string, RowTally> } {
    const records: OfferRecord[] = [];
    const kept = new Map<string, number>();
    const tallies = new Map<string, RowTally>();
    for (const outcome of outcomes) {
      const tally = new RowTally();
      tallies.set(outcome.plan.supplier.code, tally);
      // The pages of the windows count (stage 10, part 34a); the agency's and the charters' — not.
      for (const request of outcome.requests) tally.read(request, true);
      for (const request of [...outcome.agency, ...outcome.charters]) tally.read(request, false);
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike,
      // and those of the tours of a charter (part 34b).
      for (const request of [...outcome.requests, ...outcome.agency, ...outcome.charters]) {
        for (const offer of request.offers) {
          // A supplier may answer a search of one hotel with others too: they are not asked for.
          const own = hotelIds.get(outcome.plan);
          if (own !== undefined && !own.includes(offer.hotelExternalId)) {
            tally.dropped(offer, 'other_hotel');
            continue;
          }
          // The flight the customer asked for (stage 10, part 34b): each offer by its tour.
          const flight = outcome.plan.flight;
          if (flight !== undefined && !detailsFit(offer.details, flight)) {
            tally.dropped(offer, 'flight_asked');
            continue;
          }
          const record = toOfferRecord(offer, outcome.plan.supplier.id, query, rates);
          // keepsOffer, with why not (stage 10, part 83).
          const reason = dropReasonOf(offer, record, query, rates);
          if (reason !== undefined) {
            tally.dropped(offer, reason);
            continue;
          }
          // The meal of a class and above the page asked (stage 10, part 45: fitsMealFrom).
          if (keep !== undefined && !keep(record)) {
            tally.dropped(offer, 'meal');
            continue;
          }
          records.push(record);
          kept.set(outcome.plan.supplier.id, (kept.get(outcome.plan.supplier.id) ?? 0) + 1);
          tally.kept();
        }
      }
    }
    records.sort(compareOffers);
    return { records, kept, tallies };
  }

  /**
   * Every window of the dates at one supplier, at once (its transport keeps them in line); once the
   * windows of a group (agencyGroups: the days of a week at most, stage 10, part 31 — a window of a
   * week is a group of its own) answered, the hotels of the agency's list of its dates apart
   * (`agencyIds`, #askAgency). The AI's search by days (`byDays`, stage 10, part 33): the days
   * between its windows have no departure, a group of the agency's hotels goes over them; a window
   * that timed out or found the supplier unavailable is asked once more (#again). Stage 10, part
   * 34a (`paging`): then the later pages of each window (#more, PageTurns) — `paging.most` at a
   * time, the lowest page first, none started after `paging.until`; the requests of the agency's
   * hotels of the groups not yet decided are kept from them. Stage 10, part 84 (`hotelPagesUntil`):
   * every variant of the hotels named of the page — the later pages of each window (#hotelPages).
   */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
    agencyIds?: Promise<readonly string[] | undefined>,
    agencyDates?: DateWindow,
    byDays = false,
    paging?: { most: number; until: number },
    charters?: { ids: readonly string[]; dates: readonly string[] },
    hotelPagesUntil?: number,
  ): Promise<SupplierOutcome> {
    const groups = agencyGroups(windows, AGENCY_WINDOW_DAYS, byDays);
    // The requests of the agency's hotels whose group has not decided yet: kept from the later
    // pages (stage 10, part 34a); those of the tours of a charter too (part 34b); the repeats of a
    // day — one for each (part 33, the final review of part 34).
    let reserved =
      (byDays ? windows.length : 0) +
      (agencyIds === undefined ? 0 : groups.length) +
      (charters === undefined ? 0 : groups.length);
    const until = paging?.until ?? 0;
    const leave = (lower: number): PageLeave => {
      // Another search by days waits for its turn (stage 10, part 34, the final review): the later
      // pages of this one — each up to 15 s — would delay its answer; the pages read are its list.
      if (
        deadline.aborted ||
        performance.now() >= until ||
        spare.left <= LATER_PAGES_KEEP ||
        this.#byDaysSearches.waiting > 0
      ) {
        return 'stop';
      }
      return spare.left - reserved - lower > LATER_PAGES_KEEP ? 'go' : 'wait';
    };
    const take = () => {
      spare.left -= 1;
    };
    const turns = paging === undefined ? undefined : new PageTurns(paging.most, leave, take);
    const asked = await Promise.all(
      groups.map(async (group) => {
        const ranges = group.map((checkIn) => ({ checkIn, nights: query.nights }));
        // A lane of the later pages of each window, before any answer (stage 10, part 34a).
        const lanes = ranges.map(() => turns?.lane());
        const first = await Promise.all(
          ranges.map((range) => this.#ask(plan, query, range, spare, deadline, hotelIds)),
        );
        const dates = { from: group[0]!.from, to: group.at(-1)!.to };
        // The repeats (stage 10, part 33) go beside the request of the agency's hotels, not before
        // it: a repeat that waits to the deadline would leave it no time. They take the spare first.
        // Then the later pages of the window (stage 10, part 34a).
        const repeats = Promise.all(
          first.map(async (got, at) => {
            const answer = byDays
              ? await this.#again(plan, query, got, ranges[at]!, spare, deadline, hotelIds)
              : got;
            // The repeat is decided: its request is no longer kept from the later pages.
            if (byDays) {
              reserved -= 1;
              turns?.pump();
            }
            const read = await this.#more(
              plan,
              query,
              answer,
              ranges[at]!,
              lanes[at],
              deadline,
              hotelIds,
            );
            // Every variant of the hotels named (stage 10, part 84): the next pages of the window.
            return lanes[at] === undefined && hotelPagesUntil !== undefined
              ? this.#hotelPages(
                  plan,
                  query,
                  read,
                  ranges[at]!,
                  spare,
                  deadline,
                  hotelPagesUntil,
                  hotelIds,
                )
              : read;
          }),
        );
        const agencyAsked =
          agencyIds === undefined ||
          (agencyDates !== undefined &&
            (dates.to < agencyDates.from || dates.from > agencyDates.to))
            ? Promise.resolve(undefined)
            : this.#askAgency(
                plan,
                query,
                { checkIn: dates, nights: query.nights },
                first,
                spare,
                deadline,
                agencyIds,
              );
        // Decided: its request is no longer kept from the later pages (stage 10, part 34a).
        const decided =
          agencyIds === undefined
            ? agencyAsked
            : agencyAsked.finally(() => {
                reserved -= 1;
                turns?.pump();
              });
        // The tours of a charter of the group (stage 10, part 34b), beside the agency's hotels: when
        // the calendar has a charter in its dates or tells none of their days; over an occasion — of
        // the window of its departures only, as the agency's hotels.
        const outside =
          agencyDates !== undefined && (dates.to < agencyDates.from || dates.from > agencyDates.to);
        const chartered =
          charters === undefined
            ? Promise.resolve(undefined)
            : (outside || !hasCharterDay(charters.dates, dates)
                ? Promise.resolve(undefined)
                : this.#askCharters(
                    plan,
                    query,
                    { checkIn: dates, nights: query.nights },
                    first,
                    spare,
                    deadline,
                    charters.ids,
                  )
              ).finally(() => {
                reserved -= 1;
                turns?.pump();
              });
        const [answers, asked, charter] = await Promise.all([repeats, decided, chartered]);
        // A repeat that found a hotel the agency's request asked for as well: its offer stays.
        const priced = new Set(
          answers.flatMap((one) => one.offers.map((offer) => offer.hotelExternalId)),
        );
        const agency =
          asked === undefined
            ? undefined
            : { ...asked, offers: asked.offers.filter((o) => !priced.has(o.hotelExternalId)) };
        return { answers, agency, charter };
      }),
    );
    return {
      plan,
      requests: asked.flatMap((one) => one.answers),
      agency: asked.flatMap((one) => (one.agency === undefined ? [] : [one.agency])),
      charters: asked.flatMap((one) => (one.charter === undefined ? [] : [one.charter])),
    };
  }

  /**
   * The hotels of the agency's list of one group of windows at one supplier, asked apart (stage 10,
   * part 2: the page read has the cheapest hundred hotels, the agency's are dearer): only after the
   * windows answered and one of them with offers — every one failed, narrowed or empty asks nothing
   * more —, within the limit of requests (none left: not asked — the windows and their repeats have
   * it first) and the deadline of the search, the cheapest price of each hotel over the dates of the
   * group (`range`); only the hotels asked are kept. A failure is the request's own: the search goes
   * on as if it was not asked.
   */
  async #askAgency(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    windows: readonly RequestOutcome[],
    spare: { left: number },
    deadline: AbortSignal,
    agencyIds: Promise<readonly string[] | undefined>,
  ): Promise<AgencyOutcome | undefined> {
    const answered = windows.some(
      (window) => window.error === undefined && !window.narrowed && window.offers.length > 0,
    );
    if (!answered) return undefined;
    // The hotels the windows' pages have priced already need no request (their cheapest is there).
    const priced = new Set(
      windows.flatMap((window) => window.offers.map((offer) => offer.hotelExternalId)),
    );
    const ids = (await agencyIds)?.filter((id) => !priced.has(id));
    if (ids === undefined || ids.length === 0 || spare.left === 0 || deadline.aborted) {
      return undefined;
    }
    spare.left -= 1;
    // The windows have answered: the agency's hotels hold the list a share of the deadline at most.
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(this.#shareOf(deadline, AGENCY_WAIT_SHARE)),
    ]);
    const got = await this.#request(plan, query, range, wait, ids, true);
    const own = new Set(ids);
    return {
      offers: got.offers.filter((offer) => own.has(offer.hotelExternalId)),
      ...(got.error === undefined ? {} : { error: got.error }),
    };
  }

  /**
   * The tours of a charter of one group of windows at one supplier (stage 10, part 34b — the owner,
   * 2026-11-26: «чартер первым всегда, в том числе когда он дороже регулярного»; Kompas gives a
   * hotel's cheapest row only): as the agency's hotels — after the windows answered and one of them
   * with offers, within the limit of requests and a share of the deadline (AGENCY_WAIT_SHARE), the
   * cheapest row of each hotel of these tours over the dates of the group (`range`). A failure is the
   * request's own: the search goes on as if it was not asked.
   */
  async #askCharters(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    windows: readonly RequestOutcome[],
    spare: { left: number },
    deadline: AbortSignal,
    tourIds: readonly string[],
  ): Promise<AgencyOutcome | undefined> {
    const answered = windows.some(
      (window) => window.error === undefined && !window.narrowed && window.offers.length > 0,
    );
    if (!answered || spare.left === 0 || deadline.aborted) return undefined;
    spare.left -= 1;
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(this.#shareOf(deadline, AGENCY_WAIT_SHARE)),
    ]);
    const got = await this.#request({ ...plan, tourIds: [...tourIds] }, query, range, wait);
    return { offers: got.offers, ...(got.error === undefined ? {} : { error: got.error }) };
  }

  /**
   * The hotels of the agency's list each supplier of a search is asked for apart (stage 10, part 2:
   * PriorityHotels.hotelIdsFor), by the supplier's id: only a supplier that searches by hotel.
   * Unread — none: the search goes as before.
   */
  async #agencyIds(
    query: SearchQuery,
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const byHotel = plans.filter((plan) => plan.adapter.capabilities.has('hotelSearch'));
    if (byHotel.length === 0 || this.priority.hotelIdsFor === undefined) return new Map();
    try {
      return await this.priority.hotelIdsFor(
        query.country,
        byHotel.map((plan) => ({
          supplierId: plan.supplier.id,
          countryId: plan.countryId,
          resortIds: plan.resortIds,
        })),
        query.childrenAges,
      );
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the agency hotels to ask were not read: the search goes without them',
      );
      return new Map();
    }
  }

  /**
   * The night's calendars of the directions of `plans` (stage 10, part 33:
   * SearchCatalog.departureCalendars), by the supplier's id. Unread — none: every day is asked.
   */
  async #calendarsOf(plans: readonly SupplierPlan[]): Promise<Map<string, DepartureCalendar>> {
    try {
      return await this.catalog.departureCalendars(plans);
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the calendar of the departures was not read: every day is asked',
      );
      return new Map();
    }
  }

  /**
   * One window at one supplier: the first page of its offers. A range refused as too wide is
   * asked once more, narrower, if the limit of requests has room left; any other failure is the
   * window's outcome.
   */
  async #ask(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
  ): Promise<RequestOutcome> {
    const first = await this.#request(plan, query, range, deadline, hotelIds);
    if (first.error !== 'narrow_range') return { ...first, requests: 1, narrowed: false };
    const narrower = narrowRange(range);
    if (narrower === undefined || spare.left === 0)
      return { ...first, requests: 1, narrowed: false };
    spare.left -= 1;
    const second = await this.#request(plan, query, narrower, deadline, hotelIds);
    return { ...second, requests: 2, narrowed: true };
  }

  /**
   * A window of the AI's search by days that timed out or found the supplier unavailable
   * (RETRIED_ERRORS), asked once more (stage 10, part 33), the range it was last asked (the narrower
   * one after a narrow_range), while the limit has room and the search has time; any other failure,
   * or the same twice, is the window's outcome.
   */
  async #again(
    plan: SupplierPlan,
    query: SearchQuery,
    got: RequestOutcome,
    range: RequestRange,
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
  ): Promise<RequestOutcome> {
    if (
      got.error === undefined ||
      !RETRIED_ERRORS.has(got.error) ||
      spare.left === 0 ||
      deadline.aborted
    ) {
      return got;
    }
    spare.left -= 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    const again = await this.#request(plan, query, asked, deadline, hotelIds);
    return { ...again, requests: got.requests + 1, narrowed: got.narrowed, retried: true };
  }

  /**
   * The later pages of a window of the AI's search by days (stage 10, part 34a: the dialogue of
   * 26.11 — Kompas had 570 offers of Thailand on 07.01 in 6 pages, the search read the first
   * hundred): page 2 to the last the supplier counts (`pages`), each when its turn comes (`lane`,
   * PageTurns: the lowest page of the supplier's windows first), of the range the window was last
   * asked; a page failed or empty, or no turn — the window keeps what it read. No lane (the panel's
   * search, that of one hotel) — the first page only.
   */
  async #more(
    plan: SupplierPlan,
    query: SearchQuery,
    got: RequestOutcome,
    range: RequestRange,
    lane: PageLane | undefined,
    deadline: AbortSignal,
    hotelIds?: readonly string[],
  ): Promise<RequestOutcome> {
    if (lane === undefined) return got;
    const total = got.error === undefined ? (got.pages?.total ?? 1) : 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    let outcome = got;
    try {
      for (let page = 2; page <= total; page += 1) {
        if (!(await lane.turn())) break;
        const next = await this.#request(
          plan,
          query,
          asked,
          deadline,
          hotelIds,
          false,
          false,
          false,
          page,
        );
        lane.done();
        outcome = { ...outcome, requests: outcome.requests + 1 };
        if (next.error !== undefined) break;
        outcome = {
          ...outcome,
          offers: [...outcome.offers, ...next.offers],
          pages: { current: page, total },
          // The rows left out and a `searchKey` of both pages (stage 10, part 83).
          ...bothRows(outcome, next),
        };
        if (next.offers.length === 0) break;
      }
    } finally {
      lane.end();
    }
    return outcome;
  }

  /**
   * The later pages of a window of the search of the hotels named of the page (stage 10, part 84):
   * page 2 to PANEL_HOTEL_PAGES at most of those the supplier counts, of the range the window was
   * last asked, one after another; each takes a request of the spare (none left — no more) and
   * starts before `until` (LATER_PAGES_SHARE of the deadline). A page failed or empty — the window
   * keeps what it read; the pages beyond are counted unread (pagesOf, `pagesUnread`). Pages left
   * unread — one request more, the cheapest of each hotel and date (a request kept for it).
   */
  async #hotelPages(
    plan: SupplierPlan,
    query: SearchQuery,
    got: RequestOutcome,
    range: RequestRange,
    spare: { left: number },
    deadline: AbortSignal,
    until: number,
    hotelIds?: readonly string[],
  ): Promise<RequestOutcome> {
    const total = got.error === undefined ? (got.pages?.total ?? 1) : 1;
    const asked = got.narrowed ? (narrowRange(range) ?? range) : range;
    let outcome = got;
    // A request kept for the cheapest of each hotel and date (below), before the pages take the
    // spare: a window with pages beyond those read keeps one, or the fix would fail when needed.
    const kept = total > PANEL_HOTEL_PAGES && spare.left > 0;
    if (kept) spare.left -= 1;
    for (let page = 2; page <= Math.min(total, PANEL_HOTEL_PAGES); page += 1) {
      if (spare.left === 0 || deadline.aborted || performance.now() >= until) break;
      spare.left -= 1;
      const next = await this.#request(
        plan,
        query,
        asked,
        deadline,
        hotelIds,
        false,
        false,
        false,
        page,
      );
      outcome = { ...outcome, requests: outcome.requests + 1 };
      if (next.error !== undefined) break;
      outcome = {
        ...outcome,
        offers: [...outcome.offers, ...next.offers],
        pages: { current: page, total },
        // The rows left out and a `searchKey` of both pages (stage 10, part 83).
        ...bothRows(outcome, next),
      };
      if (next.offers.length === 0) break;
    }
    // Pages left unread (stage 10, part 84, review): the cheapest of each hotel and date (160) once
    // more, so no hotel or date of the window is lost behind the cheaper variants of the others.
    const unread = (outcome.pages?.current ?? 1) < total;
    if (unread && !deadline.aborted && (kept || spare.left > 0)) {
      if (!kept) spare.left -= 1;
      const cheapest = await this.#request(
        { ...plan, allVariants: false },
        query,
        asked,
        deadline,
        hotelIds,
      );
      outcome = { ...outcome, requests: outcome.requests + 1 };
      if (cheapest.error === undefined) {
        const at = (offer: SupplierOffer) => `${offer.hotelExternalId}|${offer.checkIn}`;
        const seen = new Set(outcome.offers.map(at));
        outcome = {
          ...outcome,
          offers: [...outcome.offers, ...cheapest.offers.filter((offer) => !seen.has(at(offer)))],
          ...bothRows(outcome, cheapest),
        };
      }
    } else if (kept) {
      spare.left += 1;
    }
    return outcome;
  }

  async #request(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    deadline: AbortSignal,
    hotelIds?: readonly string[],
    cheapestOfHotel = false,
    withoutSeats = false,
    byDate = false,
    page = 1,
  ): Promise<{
    offers: SupplierOffer[];
    error?: SupplierErrorKind;
    busy?: boolean;
    pages?: { current: number; total: number };
    unread?: readonly SupplierUnreadRow[];
    dynamic?: boolean;
  }> {
    try {
      const listing = await plan.adapter.searchOffers(
        {
          departureId: plan.departureId,
          countryId: plan.countryId,
          resortIds: plan.resortIds,
          mealIds: plan.mealIds,
          starGroupIds: plan.starGroupIds,
          checkIn: range.checkIn,
          nights: range.nights,
          adults: query.adults,
          childrenAges: query.childrenAges,
          ...(hotelIds === undefined ? {} : { hotelIds }),
          ...(cheapestOfHotel ? { cheapestOfHotel: true } : {}),
          ...(withoutSeats ? { withoutSeats: true } : {}),
          ...(byDate ? { byDate: true } : {}),
          // The tours of the flight asked, or a row a hotel and tour (stage 10, part 34b).
          ...(plan.tourIds === undefined || plan.tourIds.length === 0
            ? {}
            : { tourIds: plan.tourIds }),
          ...(plan.byTour === true ? { byTour: true } : {}),
          // Every variant of the hotels named (stage 10, part 84).
          ...(plan.allVariants === true ? { allVariants: true } : {}),
        },
        page,
        { signal: deadline },
      );
      // The pages the supplier counts (stage 10, part 34a: #more reads the later ones); the rows
      // left out and a `searchKey` of the answer (stage 10, part 83: RowTally).
      return {
        offers: listing.items,
        ...(listing.pages === undefined ? {} : { pages: listing.pages }),
        ...(listing.unread === undefined ? {} : { unread: listing.unread }),
        ...(listing.dynamic === true ? { dynamic: true } : {}),
      };
    } catch (error) {
      if (error instanceof SupplierError) {
        // An adapter answers "nothing matches" with no offers; one that throws it is no failure.
        if (error.code === 'no_results') return { offers: [] };
        return { offers: [], error: error.code, ...(error.busy ? { busy: true } : {}) };
      }
      if (deadline.aborted) return { offers: [], error: 'timeout' };
      // Not the supplier's failure: ours. The search goes on without this window, and says so.
      this.logger.error(
        { err: error, supplier: plan.supplier.code },
        'search request failed on our side',
      );
      return { offers: [], error: 'unknown' };
    }
  }

  async #results(
    search: Search,
    cached: boolean,
    pageSize: number,
    options: SearchOptions,
  ): Promise<AiSearchResults> {
    // The list of the AI, unless the caller reads the offers itself (stage 10, part 49: listless).
    const aiList = options.forAi === true && options.listless !== true;
    const [page, missing] = await Promise.all([
      // One hotel: its best offer of each date (stage 9, part 1); the AI's list — picked (part 3).
      options.hotel === undefined && aiList
        ? this.#aiPage(search, pageSize, options)
        : this.store
            .page(
              search.id,
              1,
              pageSize,
              options.hotel === undefined ? {} : { distinctDates: true },
            )
            .then((offers) => ({
              offers,
              picks: undefined,
              agencyNotes: undefined,
              beachLines: undefined,
              priceLevels: undefined,
              choices: undefined,
              candidates: undefined,
              cheapestOther: undefined,
              told: {},
            })),
      this.#missingRates(search),
    ]);
    // What the whole search has of the flights (stage 10, part 34b): of the AI's list only.
    const flights =
      options.hotel === undefined && aiList ? await this.#flightsTold(search, options) : undefined;
    const {
      offers,
      picks,
      agencyNotes,
      beachLines,
      priceLevels,
      choices,
      candidates,
      cheapestOther,
      told,
    } = page;
    // The candidates have the offers of the list among them (stage 9, part 7).
    const links = await this.links.linksFor(candidates?.offers ?? offers, { ensure: aiList });
    return {
      kind: 'results',
      searchId: search.id,
      partial: search.partial,
      cached,
      searchedAt: search.createdAt.toISOString(),
      // Without the rows of the answers (stage 10, part 83): the administrator's alone.
      suppliers: search.supplierResults.map(answerStatus),
      total: search.resultCount,
      offers: offers.map((offer) =>
        toOfferSummary(
          offer,
          links.get(offer.id)?.hotel ?? null,
          links.get(offer.id)?.tour ?? null,
        ),
      ),
      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
      // What the list is made of (stage 10, part 3): the directions to choose, the New Year.
      ...told,
      ...(flights === undefined ? {} : { flights }),
      // Nothing but the offers without a meal, none asked (stage 10, part 42).
      ...(dropsRoomOnly(search.query, options) && onlyRoomOnly(offers)
        ? { onlyRoomOnly: true as const }
        : {}),
      ...(picks === undefined ? {} : { picks }),
      ...(agencyNotes === undefined || Object.keys(agencyNotes).length === 0
        ? {}
        : { agencyNotes }),
      // The lines of the beach known (stage 10, part 7): none known — no field, as before.
      ...(beachLines === undefined || Object.keys(beachLines).length === 0 ? {} : { beachLines }),
      // The levels of price of a list without a budget (stage 10, part 19).
      ...(priceLevels === undefined || Object.keys(priceLevels).length === 0
        ? {}
        : { priceLevels }),
      ...(choices === undefined || Object.keys(choices).length === 0 ? {} : { choices }),
      ...(candidates === undefined
        ? {}
        : {
            candidates: {
              ...candidates,
              offers: candidates.offers.map((offer) => ({
                ...offer,
                hotelLink: links.get(offer.id)?.hotel ?? null,
              })),
            },
          }),
      ...(cheapestOther === undefined
        ? {}
        : {
            cheapestOther: {
              price: cheapestOther.price,
              currency: cheapestOther.currency,
              priceKgs: cheapestOther.priceKgs,
              resort: cheapestOther.resortName,
            },
          }),
    };
  }

  /**
   * What a list of the AI is made of (aiScope: the direction, the New Year, the meal of the agency's
   * rule, the directions asked) over `offers` of the search — one reading for the list of a search
   * (#aiPage) and for the rooms put together of the searches of their parties (`searchOffers`).
   * `read` gives the stored offer, its hotel and the price the order compares.
   */
  async #scopeOf<T>(
    search: Search,
    offers: readonly T[],
    read: (offer: T) => { stored: StoredOffer; hotel: string; price: number },
    asked: SearchOptions,
  ): Promise<{ scope: Scope<T>; mealRules: ReturnType<typeof mealRulesOf> }> {
    const [defaultMeals, noDirection, directionsShown, names] = await Promise.all([
      this.settings.get('search.defaultMeals'),
      this.settings.get('search.noDirectionCountries'),
      settingOf(this.settings, 'search.directionsShown'),
      settingOf(this.settings, 'search.directionNames'),
    ]);
    const placeNames = parseDirectionNames(names.names).names;
    // The meal of the agency's rule of the country when the customer named none (stage 10, part 4).
    const mealRules =
      search.query.meals.length > 0 ? [] : mealRulesOf(defaultMeals, search.query.country);
    // The regions of their towns in the catalogs: the directions of the country (stage 10, part
    // 3). Unread — no direction is asked, the list is that of before.
    const regions = await this.catalog
      .resortRegions(
        offers
          .map((one) => read(one).stored)
          .map((offer) => ({
            supplierId: offer.supplierId,
            externalId: offer.resortExternalId,
          })),
      )
      .catch((error: unknown) => {
        this.logger.warn(
          { err: error },
          'the regions of the resorts were not read: no direction is asked',
        );
        return new Map<string, ResortRegion>();
      });
    // The class of the meal of each offer (stage 10, part 4): its meal group, else its meal; once.
    const mealClasses = new Map<string, MealClass | null>();
    const mealOf = (offer: StoredOffer): MealClass | null => {
      if (!mealClasses.has(offer.id)) {
        mealClasses.set(offer.id, mealClassOf(readOfferRaw(offer.raw).mealGroup, offer.meal));
      }
      return mealClasses.get(offer.id) ?? null;
    };
    // The region of the town of an offer, by the name of the setting for the customer (part 11).
    const regionOf = (offer: StoredOffer): ResortRegion | null => {
      const region = regions.get(resortKey(offer.supplierId, offer.resortExternalId));
      return region === undefined ? null : customerRegion(placeNames, region);
    };
    // What the scope of the list reads of an offer (stage 10, part 3).
    const factsOf = (one: T): ScopeFacts => {
      const { stored, hotel, price } = read(one);
      return {
        hotel,
        resort: customerPlaceName(placeNames, stored.resortName) ?? stored.resortName,
        region: regionOf(stored),
        checkIn: stored.checkIn,
        nights: stored.nights,
        price,
        mealClass: mealOf(stored),
      };
    };
    const scope = aiScope(offers, factsOf, {
      newYear: asked.newYear === true && canSpanNewYear(search.query.checkIn, search.query.nights),
      // Stage 10, part 16: any days the trip must hold.
      occasion:
        asked.occasion !== undefined &&
        canHoldOccasion(search.query.checkIn, search.query.nights, asked.occasion)
          ? asked.occasion
          : null,
      direction: asked.direction ?? null,
      destination: asked.destination ?? null,
      resortsNamed: search.query.resorts.length > 0,
      // Stage 10, part 4: the meal of the agency's rule; the countries the owner asked no direction of.
      meals: mealRules,
      askDirection: asksDirection(noDirection, search.query.country),
      directionsShown,
    });
    return { scope, mealRules };
  }

  /**
   * The AI's list (stage 9, part 3): picked by pickOffers from the cheapest offers of each hotel,
   * by price, with why each is in it. Stage 10, part 1: the hotels of the agency's list among them
   * (their cheapest offers too, however dear), with their marks, `search.priorityPlaces` places and
   * the children of the search; what the agency says of each listed hotel of its list. Stage 9,
   * part 6: for a family (`needsStudy`) the hotels of a shortlist of `search.studyHotels` places are
   * studied whole first (#studied), each listed by its variant that suits the party, with what the
   * AI is told of it (`choices`); a list with a variant is stored as a search of its own. Stage 9,
   * part 7 (`withCandidates`): the candidates of the list the model chooses from as well
   * (pickCandidates over a shortlist of `search.studyHotels` places), what the AI is told of each of
   * them, and the code's list not stored — aiList stores the list shown. Stage 10, part 2: a list
   * of the agency's hotels only tells the cheapest offer beside it (cheaperBesides). Stage 10, part
   * 3 (aiScope), before the study and the candidates: the trips over the New Year when asked, and
   * the direction chosen — the offers in several directions and none chosen, no list: the
   * directions (`told`); the price before the holiday beside a list over it.
   */
  async #aiPage(
    search: Search,
    limit: number,
    asked: SearchOptions,
  ): Promise<{
    offers: StoredOffer[];
    picks: Record<string, OfferPickReason>;
    agencyNotes: Record<string, string>;
    beachLines: Record<string, number>;
    priceLevels: Record<string, PriceLevel>;
    choices: Record<string, OfferChoice>;
    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
    /** The cheapest offer beside a list of the agency's hotels only (stage 10, part 2). */
    cheapestOther?: StoredOffer;
    /** What the list is made of (stage 10, part 3). */
    told: ScopeTold;
  }> {
    const started = performance.now();
    const conversationId = asked.conversationId;
    const withCandidates = asked.candidates === true;
    const [marks, priorityPlaces, studyHotels] = await Promise.all([
      this.store
        .hotelNames(search.id)
        .then((names) => this.priority.marksFor(search.query.country, names))
        .catch((error: unknown) => {
          // The agency's list only adds places and notes: unread, the list is that of before.
          this.logger.warn(
            { err: error },
            'the agency hotels were not read: the list goes without them',
          );
          return new Map<string, PriorityHit>();
        }),
      this.settings.get('search.priorityPlaces'),
      this.settings.get('search.studyHotels'),
    ]);
    // The numbers of the choice of the list and the names of the places (stage 10, part 11).
    const [score, minReviews, mealNear, beforeNewYear, ownBedFrom] = await Promise.all([
      settingOf(this.settings, 'search.preferredScore'),
      settingOf(this.settings, 'search.minReviews'),
      settingOf(this.settings, 'search.mealNearPercent'),
      settingOf(this.settings, 'search.beforeNewYearPercent'),
      // Who needs a place of their own (stage 10, part 92: fittingPool).
      settingOf(this.settings, 'search.ownBedFromAge'),
    ]);
    const beforeShare = (100 - beforeNewYear) / 100;
    // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
    const agencyPlaces = asked.cheaper === true ? 0 : priorityPlaces;
    // The trips that hold the holiday asked (stage 10, part 34a: «Пхукет из Алматы на Новый год»,
    // 17.12–07.01 — the three cheapest of every hotel were back before it, and the list said none
    // held the 31st, though 57 of 159 offers did): the cheapest of each hotel among them are
    // candidates too, before the scope keeps those that hold it.
    const heldDays =
      asked.occasion !== undefined &&
      canHoldOccasion(search.query.checkIn, search.query.nights, asked.occasion)
        ? asked.occasion
        : undefined;
    const overNewYear =
      asked.newYear === true && canSpanNewYear(search.query.checkIn, search.query.nights);
    const held =
      heldDays === undefined && !overNewYear
        ? []
        : heldRanks(await this.store.trips(search.id), heldDays ?? null, AI_OFFERS_PER_HOTEL);
    // The hotels the customer saw are left out (stage 10, part 93: `excludeHotels`): as many more
    // candidates are read.
    const excluded = asked.excludeHotels ?? new Set<string>();
    const read = await this.store.aiCandidates(search.id, {
      perHotel: AI_OFFERS_PER_HOTEL,
      max: AI_CANDIDATES_MAX + excluded.size * AI_OFFERS_PER_HOTEL,
      score,
      minReviews,
      alsoHotels: [...marks.keys()].filter((key) => !excluded.has(key)),
      alsoRanks: held,
    });
    const keyOf = offerHotelKey;
    const candidates =
      excluded.size === 0 ? read : read.filter((offer) => !excluded.has(keyOf(offer)));
    // The beach of the agency's hotels by Booking.com before the agency's line (stage 10, part 52;
    // the owner: «Линия пляжа - тоже с Booking»): on the beach — the first line; not — not the first.
    const agencyOffers = candidates.filter((offer) => marks.has(keyOf(offer)));
    const booked: ReadonlyMap<string, HotelFacts> =
      agencyOffers.length === 0
        ? new Map()
        : ((await this.links.factsFor?.(agencyOffers)) ?? new Map());
    const beachOf = new Map<string, BookingBeach>();
    for (const offer of agencyOffers) {
      const beach = bookingBeachOf(booked.get(offer.id));
      if (beach !== undefined) beachOf.set(keyOf(offer), beach);
    }
    // Prices compare in som; an offer without a som price comes after those with one (as the
    // order of the search has it), unless none has one.
    const inSom = candidates.some((offer) => offer.priceKgs !== null);
    const candidateOf = (offer: StoredOffer, rated: boolean): AiCandidate => ({
      id: offer.id,
      hotel: keyOf(offer),
      room: offer.room,
      meal: offer.meal,
      stars: offer.stars,
      price: inSom ? (offer.priceKgs ?? Number.MAX_SAFE_INTEGER) : offer.price,
      rated,
      block: isBlockTour(readOfferRaw(offer.raw).tour ?? ''),
      // Charters first (stage 10, part 34b).
      regular: isRegularOffer(offer.raw),
      agency: marks.get(keyOf(offer))?.mark ?? null,
      adultsFrom: marks.get(keyOf(offer))?.adultsOnlyFrom ?? null,
      beachLine: beachLineOf(beachOf.get(keyOf(offer)), marks.get(keyOf(offer))?.beachLine),
      stored: offer,
    });
    const options: PickOptions = {
      limit,
      starsAsked: search.query.stars,
      mealAsked: search.query.meals.length > 0,
      agencyPlaces,
      childrenAges: search.query.childrenAges,
      mealNear: (100 + mealNear) / 100,
      // Three levels of price (stage 10, part 19): no budget named, not «дешевле».
      levels: asked.levels === true && search.query.budget === undefined && asked.cheaper !== true,
    };
    const found = candidates.map((offer) => candidateOf(offer, offer.rated));
    // What the list is made of (stage 10, part 3): before the study and the model's candidates —
    // a direction nobody chose is neither studied nor offered.
    const { scope, mealRules } = await this.#scopeOf(
      search,
      found,
      (one) => ({ stored: one.stored, hotel: one.hotel, price: one.price }),
      asked,
    );
    if (scope.kind === 'directions') {
      return {
        offers: [],
        picks: {},
        agencyNotes: {},
        beachLines: {},
        priceLevels: {},
        choices: {},
        told: {
          // The price «от» is that of the offers a list could have: the order (and the eight shown)
          // is by it.
          directions: scope.directions
            .map((one) => listableDirection(one, options))
            .sort((one, other) => one.cheapest.price - other.cheapest.price)
            .map(aiDirectionOf),
          ...(scope.directionUnknown ? { directionUnknown: true as const } : {}),
          ...(scope.newYearMissed ? missedOf(asked) : {}),
        },
      };
    }
    const all = scope.offers;
    // Beside a list over the New Year, the cheapest trip back before it, when it is much cheaper.
    const toldOf = (): ScopeTold => {
      const before = cheapestAllowed(scope.beforeNewYear, options);
      // The holiday's dearness: the cheapest trip over it the list could have, not the list's.
      const over = scope.newYearMissed ? undefined : cheapestAllowed(all, options);
      const cheaper =
        before !== undefined &&
        over !== undefined &&
        cheaperBefore(before.price, [over.price], beforeShare)
          ? beforeNewYearOf(before.stored)
          : undefined;
      return {
        ...(scope.direction === undefined ? {} : { direction: scope.direction.name }),
        ...(scope.newYearMissed ? missedOf(asked) : {}),
        // Stage 10, part 16: the occasion's own fields; the New Year's — as before.
        ...(cheaper === undefined
          ? {}
          : asked.occasion === undefined
            ? { beforeNewYear: cheaper }
            : { outsideOccasion: cheaper }),
        ...(scope.elsewhere.length > 0
          ? { occasionElsewhere: scope.elsewhere.slice(0, OCCASION_ELSEWHERE).map(aiDirectionOf) }
          : {}),
        // The meal of the agency's rule (stage 10, part 4): the list is of it, or a direction lacks it.
        ...(scope.mealWidened ? { mealWidened: true as const } : {}),
        // The meals of the rules applied are told when kept or, none of them, widened.
        ...(scope.mealTold.length > 0 ? { defaultMeal: [...scope.mealTold] } : {}),
      };
    };
    // The party and what it asked of the places of the children (stage 10, part 92).
    const party: VariantParty = {
      adults: search.query.adults,
      childrenAges: search.query.childrenAges,
      ownBedFrom,
      ...(asked.childPlaces === undefined ? {} : { places: asked.childPlaces }),
    };
    const studied =
      studyHotels > 0 && all.length > 0 && needsStudy(search.query)
        ? await this.#studied(
            search,
            all,
            { ...options, limit: Math.max(limit, studyHotels) },
            candidateOf,
            conversationId,
            // The hotels listed by the meal of the rule are studied by it (stage 10, part 4).
            mealRules.length === 0 ? undefined : scope.mealRuled,
            // The flight asked (stage 10, part 34b): a variant of another tour is not of this list.
            flightAskOf(asked.charterOnly === true, asked.airline),
            asked.childPlaces,
          )
        : all;
    // Only what holds the party (stage 10, part 92): what does not is never listed; what the
    // supplier says too little of — while fewer hotels than the list holds it. None — told.
    const fitting = fittingPool(studied, party, limit);
    // Not known whether the party sleeps there: listed only when the fitting are fewer (putBackOf).
    const unknownHotels = new Set(fitting.unknown);
    const pool = fitting.pool.map((one) =>
      unknownHotels.has(one.hotel) ? { ...one, placesUnknown: true } : one,
    );
    const noFitting =
      pool.length === 0 && studied.length > 0 ? { noFitting: { hotels: fitting.hotels } } : {};
    // The cheapest offers beside the list are those the party may be offered too.
    const offerable = fittingPool(all, party, limit).pool;
    if (withCandidates) {
      // Charters first (stage 10, part 34b): the agency's hotels first among them.
      const { list, candidates } = pickCandidatesChartersFirst(
        pool,
        options,
        Math.max(limit, studyHotels),
      );
      if (studied !== all) {
        this.#tellStudy(
          search.id,
          studied,
          list.map(({ offer }) => offer.stored.id),
        );
      }
      const picks: Record<string, OfferPickReason> = {};
      const agencyNotes: Record<string, string> = {};
      const beachLines: Record<string, number> = {};
      const priceLevels: Record<string, PriceLevel> = {};
      const choices: Record<string, OfferChoice> = {};
      const required: Record<string, RequiredReason> = {};
      const putBack: Record<string, PutBackReason> = {};
      for (const one of candidates) {
        const id = one.offer.stored.id;
        picks[id] = one.why;
        const hit = marks.get(keyOf(one.offer.stored));
        if (hit !== undefined) agencyNotes[id] = hit.note;
        if (hit !== undefined && hit.beachLine !== null) beachLines[id] = hit.beachLine;
        if (one.offer.choice !== undefined) choices[id] = one.offer.choice;
        if (one.level !== undefined) priceLevels[id] = one.level;
        if (one.required !== null) required[id] = one.required;
        if (one.putBack !== null) putBack[id] = one.putBack;
      }
      const cheaper = cheaperBesides(offerable, options, list);
      return {
        offers: list.map(({ offer }) => offer.stored),
        picks,
        agencyNotes,
        beachLines,
        priceLevels,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        told: { ...toldOf(), ...noFitting },
        candidates: {
          offers: candidates.map(({ offer }) => offer.stored),
          list: list.map(({ offer }) => offer.stored.id),
          required,
          putBack,
        },
      };
    }
    // Charters first (stage 10, part 34b): the agency's hotels first among them.
    const picked = pickChartersFirst(pool, options);
    if (studied !== all) {
      this.#tellStudy(
        search.id,
        studied,
        picked.map(({ offer }) => offer.stored.id),
      );
    }
    // A variant studied is an offer of a search of its own, and a list is the offers of one search
    // (ConversationOffers): a list with a variant is stored as one.
    const offers = picked.some(({ offer }) => offer.stored.searchId !== search.id)
      ? await this.#storedList(
          search,
          picked.map(({ offer }) => offer.stored),
          conversationId,
          started,
        )
      : picked.map(({ offer }) => offer.stored);
    const picks: Record<string, OfferPickReason> = {};
    const agencyNotes: Record<string, string> = {};
    const beachLines: Record<string, number> = {};
    const priceLevels: Record<string, PriceLevel> = {};
    const choices: Record<string, OfferChoice> = {};
    picked.forEach(({ offer, why, level }, at) => {
      const id = offers[at]!.id;
      picks[id] = why;
      if (level !== undefined) priceLevels[id] = level;
      const hit = marks.get(keyOf(offer.stored));
      if (hit !== undefined) agencyNotes[id] = hit.note;
      if (hit !== undefined && hit.beachLine !== null) beachLines[id] = hit.beachLine;
      if (offer.choice !== undefined) choices[id] = offer.choice;
    });
    const cheaper = cheaperBesides(offerable, options, picked);
    return {
      offers,
      picks,
      agencyNotes,
      beachLines,
      priceLevels,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
      told: { ...toldOf(), ...noFitting },
    };
  }

  /**
   * The line `ai list studied` of a family's list (stage 10, part 49): how many hotels of the
   * shortlist were studied and listed, and the farthest place listed (studyTally) — after the list
   * is picked; `search done` comes before it, and not at all of a search the cache gave back.
   */
  #tellStudy(searchId: string, pool: readonly AiCandidate[], listed: readonly string[]): void {
    this.logger.info({ searchId, ...studyTally(pool, new Set(listed)) }, 'ai list studied');
  }

  /**
   * The candidates of a family's list (stage 9, part 6): the hotels pickOffers lists in the places
   * of `shortlist`, studied whole (OfferStudy). A hotel studied — by its variant that suits the
   * party (chooseVariant) of those the search allows (fitsSearch: the budget, the meal named), with
   * what the AI is told of it; a hotel not studied — by its offers of the search, as before. Hotels
   * beyond the shortlist are not listed: a family gets hotels whose rooms are known. Stage 10,
   * part 4: a hotel listed by the meal of the agency's rule (`ruled`) — by its variants of it only.
   */
  async #studied(
    search: Search,
    all: readonly AiCandidate[],
    shortlist: PickOptions,
    candidateOf: (offer: StoredOffer, rated: boolean) => AiCandidate,
    conversationId: string | undefined,
    ruled?: ReadonlyMap<string, readonly MealClass[]>,
    flight?: FlightAsk,
    places?: ChildPlaces,
  ): Promise<AiCandidate[]> {
    // The hotels on a charter studied first (stage 10, part 34b).
    const short = pickChartersFirst(all, shortlist);
    // The variants studied are kept longer than the search (stage 10, part 49).
    const reuseMinutes = await this.settings.get('search.studyCacheMinutes');
    const [studied, rates, ownBedFrom, nightUntil] = await Promise.all([
      this.study
        .study(
          short.map(({ offer }) => offer.stored),
          search,
          { ...(conversationId === undefined ? {} : { conversationId }), reuseMinutes },
        )
        .catch((error: unknown) => {
          // The study only fits the list to the family: failed, the list is that of the search.
          this.logger.warn(
            { err: error },
            'the hotels of the list were not studied: the list goes as found',
          );
          return new Map<string, StoredOffer[]>();
        }),
      this.settings.get('business.kgsRates'),
      // A bed of its own and the flight of the night (stage 10, part 11).
      settingOf(this.settings, 'search.ownBedFromAge'),
      settingOf(this.settings, 'search.nightFlightUntil'),
    ]);
    const party: VariantParty = {
      adults: search.query.adults,
      childrenAges: search.query.childrenAges,
      ownBedFrom,
      nightUntil: nightUntil.time,
      // What the customer asked of the places of the children (stage 10, part 92).
      ...(places === undefined ? {} : { places }),
    };
    return short.flatMap(({ offer }) => {
      const own = all.filter((one) => one.hotel === offer.hotel);
      const meals = new Set(own.map((one) => normalizeName(one.meal)));
      const ofRule = (variant: StoredOffer): boolean => {
        const own = ruled?.get(offer.hotel);
        if (own === undefined) return true;
        const meal = mealClassOf(readOfferRaw(variant.raw).mealGroup, variant.meal);
        return meal !== null && own.includes(meal);
      };
      // The flight asked and the kind of the flight of the hotel's offer (stage 10, part 34b, the
      // final review): a variant of another tour — a scheduled flight beside a charter, another
      // airline — is not the hotel's of this list.
      const regular = isRegularOffer(offer.stored.raw);
      const ofFlight = (variant: StoredOffer): boolean => {
        const { tour, regularFlight } = readOfferRaw(variant.raw);
        return (
          isRegularOffer(variant.raw) === regular &&
          (flight === undefined || fitsFlight(tour, regularFlight, flight))
        );
      };
      const variants = (studied.get(offer.id) ?? [])
        .filter(
          (variant) =>
            fitsSearch(variant, search.query, meals, rates) && ofRule(variant) && ofFlight(variant),
        )
        .map(studiedVariant);
      const choice = chooseVariant(variants, party);
      if (choice === undefined) return own;
      // No variant of the hotel holds the party (stage 10, part 92): kept marked `not` — fittingPool
      // lists none of it and counts it among the hotels looked at (noFitting).
      if (choice.places.fit === 'not') {
        return [{ ...candidateOf(choice.chosen.stored, offer.rated), fit: 'not' as const }];
      }
      const told = offerChoiceOf(choice, party, variants.length);
      // Whether each child has a bed of its own: a place the model's choice keeps (stage 9, part 7).
      // Stage 10, part 65: no family room of the hotel as a second candidate for a party of four
      // and more — the cheapest variant that suits only (the owner, 2026-12-08).
      return [
        {
          ...candidateOf(choice.chosen.stored, offer.rated),
          choice: told,
          childBed: told.childBed,
          fit: choice.places.fit,
        },
      ];
    });
  }

  /**
   * The AI's list stored as a search of its own (stage 9, part 6): the variants studied are offers
   * of the searches of their hotels, and the conversation numbers a list by the offers of one search
   * (stage 6, part 5d). The request and the suppliers of the search it is picked from; nothing finds
   * it by its hash (aiListHash).
   */
  async #storedList(
    search: Search,
    offers: readonly StoredOffer[],
    conversationId: string | undefined,
    started: number,
  ): Promise<StoredOffer[]> {
    const list = await this.store.save({
      ...(conversationId === undefined ? {} : { conversationId }),
      query: search.query,
      queryHash: aiListHash(search.id),
      partial: search.partial,
      supplierResults: search.supplierResults.map(answerStatus),
      durationMs: Math.round(performance.now() - started),
      offers: offers.map(offerRecordOf),
    });
    return this.store.page(list.id, 1, offers.length);
  }

  /**
   * The som rates whose absence kept the search's budget from applying to some offers (stage 4,
   * part 7): read with the results, of a search from the cache too; nothing is read for a search
   * without a budget or without offers.
   */
  async #missingRates(search: Search): Promise<string[]> {
    const budget = search.query.budget;
    if (budget === undefined || search.resultCount === 0) return [];
    const [currencies, rates] = await Promise.all([
      this.store.currencies(search.id),
      this.settings.get('business.kgsRates'),
    ]);
    return missingBudgetRates(budget, currencies, rates);
  }
}

/** The offers a supplier's outcome answered with, before any is dropped (stage 10, part 45). */
function offersOf(outcome: SupplierOutcome): number {
  return [...outcome.requests, ...outcome.agency, ...outcome.charters].reduce(
    (sum, request) => sum + request.offers.length,
    0,
  );
}

/** The requests a supplier's outcome sent: its windows, their repeats, the agency's hotels. */
function requestsOf(outcome: SupplierOutcome): number {
  return (
    outcome.requests.reduce((sum, request) => sum + request.requests, 0) +
    outcome.agency.length +
    outcome.charters.length
  );
}

/**
 * The pages of the windows of one supplier read and left unread (stage 10, part 34a: the log of
 * `search done`): a window that failed read none; one the supplier counts no pages of — one.
 */
function pagesOf(outcome: SupplierOutcome): { supplier: string; read: number; unread: number } {
  let read = 0;
  let unread = 0;
  for (const request of outcome.requests) {
    if (request.error !== undefined && request.pages === undefined) continue;
    const current = request.pages?.current ?? 1;
    read += current;
    unread += Math.max(0, (request.pages?.total ?? current) - current);
  }
  return { supplier: outcome.plan.supplier.code, read, unread };
}

/** A status with the pages of its windows left unread (stage 10, part 84), when there are. */
function withPagesUnread(
  status: SearchSupplierStatus,
  outcome: SupplierOutcome,
): SearchSupplierStatus {
  const { unread } = pagesOf(outcome);
  return unread > 0 ? { ...status, pagesUnread: unread } : status;
}

/** How one supplier took part, for the answer and the stored search. */
function statusOf(
  plan: SupplierPlan,
  outcome: SupplierOutcome | undefined,
  offers: number,
): SearchSupplierStatus {
  const base = { supplier: plan.supplier.code, name: plan.supplier.name, offers };
  if (outcome === undefined) {
    return {
      ...base,
      outcome: 'not_searched',
      requests: 0,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: plan.skipReason ?? 'request_cap',
    };
  }
  const failed = outcome.requests.filter((request) => request.error !== undefined);
  // The supplier's own failures first: a request that only waited for our slots blames nobody.
  const own = failed.filter((request) => request.busy !== true);
  const narrowed = outcome.requests.some((request) => request.narrowed);
  // A narrowed repeat answered for part of the range only: as partial as a failed window.
  const complete = failed.length === 0 && !narrowed;
  return {
    ...base,
    outcome: complete ? 'ok' : failed.length === outcome.requests.length ? 'failed' : 'partial',
    // The requests of the agency's hotels were sent too (stage 10, part 2); their failures are not
    // the supplier's outcome.
    requests: requestsOf(outcome),
    narrowed,
    error: (own[0] ?? failed[0])?.error ?? null,
    busy: failed.length > 0 && own.length === 0,
    skipReason: null,
  };
}

/** A supplier without the country from the city (stage 10, part 45): not asked, no route. */
function unsoldStatus({
  supplier,
}: {
  supplier: { code: string; name: string };
}): SearchSupplierStatus {
  return {
    supplier: supplier.code,
    name: supplier.name,
    offers: 0,
    outcome: 'not_searched',
    requests: 0,
    narrowed: false,
    error: null,
    busy: false,
    skipReason: 'no_route',
  };
}

/** The place of a look (stage 10, parts 9 and 15): the direction chosen, else the destination. */
function placeKeyOf(place: { direction?: string | null; destination?: string | null }): string {
  const direction = place.direction?.trim() ?? '';
  return direction !== '' ? direction : (place.destination?.trim() ?? '');
}
