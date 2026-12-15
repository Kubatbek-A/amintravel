import { randomUUID } from 'node:crypto';
import type { EmptyLook, NearestDate } from '../../search/empty-look.js';
import {
  type AiModel,
  aiCostUsd,
  type FlightLeg,
  type FlightPoint,
  mealClassOf,
  type OfferChoice,
  type OfferContentsResponse,
  type OfferPickReason,
  type PackageItem,
  type PriorityHotelMark,
  SETTINGS,
  type SearchOptionsQuery,
  type SearchOptionsResponse,
  type SearchQuery,
  type SearchResponse,
  type SearchSupplierStatus,
} from '@amin/contracts';
import type { ResponseUsage } from 'openai/resources/responses/responses';
import {
  type DestinationCalendar,
  type DestinationRow,
  destinationsInWindow,
} from '../../destinations/destination-calendar.js';
import type { StopList } from '../../destinations/stopped-destinations.js';
import type { HotelLinks } from '../../hotels/hotel-links.js';
import {
  fitArticles,
  type KnowledgeFound,
  type KnowledgeHit,
  type KnowledgeSearch,
} from '../../knowledge/knowledge-search.js';
import { searchWords } from '../../knowledge/knowledge-text.js';
import type { Channel, Message } from '../../db/schema.js';
import { fittingPool, fittingVariants } from '../../search/fitting-list.js';
import type { FinalPrice, OfferFinalPrice } from '../../search/final-price.js';
import type { KeptPhotos, KeptRoom } from '../../priority-hotels/hotel-photo-pick.js';
import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
import type { HotelCandidate, HotelFinder } from '../../search/hotel-finder.js';
import type { HotelVariantsOptions, HotelVariantsResult } from '../../search/hotel-variants.js';
import type {
  ContentsOffer,
  FlightsOffer,
  ListFacts,
  ListFlights,
  OfferContents,
} from '../../search/offer-contents.js';
import {
  aiScope,
  asksDirection,
  cheaperBefore,
  mealRulesOf,
  namesPlace,
  type ResortRegion,
} from '../../search/ai-scope.js';
import {
  cheaperBesides,
  cheapestAllowed,
  listableDirection,
  pickCandidates,
  type PriceLevel,
} from '../../search/offer-pick.js';
import { looseName } from '../../search/search-catalog.js';
import {
  addDays,
  canHoldOccasion,
  canSpanNewYear,
  dateIn,
  type DateWindow,
  normalizeName,
  occasionWindows,
  SEARCH_TIME_ZONE,
  spansNewYear,
} from '../../search/search-plan.js';
import { offerCharges, type OfferCharges } from '../../search/offer-charges.js';
import { offerHotelKey, type StoredOffer, toOfferSummary } from '../../search/search-store.js';
import { airlineAsked, tourFlies } from '../../search/flight-filter.js';
import { asksRoomOnly, dropRoomOnly } from '../../search/room-only.js';
import {
  aiDirectionOf,
  type AiSearchResponse,
  beforeNewYearOf,
  type NearDatesAsk,
  type NearDatesResult,
  type SearchOptions,
  SearchQueryError,
} from '../../search/search.service.js';
import {
  type AiContext,
  assembleContext,
  type ContextBuildOptions,
  type HistoryMessage,
  awayOf,
  excursionCountriesNow,
  SHOWN_OFFERS_IN_CONTEXT,
  type VoiceState,
} from '../ai-context.js';
import { formatMoney } from '../ai-format.js';
import {
  type AiExcursionLeadOutcome,
  type AiExcursionLeadRequest,
  type AiLeadOutcome,
  type AiLeadRequest,
  PHONE_ASKED,
} from '../ai-leads.js';
import type { ExcursionTourData, ExcursionToursReader } from '../../excursions/excursion-tours.js';
import { EXCURSION_SAMPLES } from '../../excursions/excursion-samples.js';
import {
  EXCURSION_FACTS,
  EXCURSION_POSTER_SAMPLES,
} from '../../excursions/excursion-poster-texts.js';
import { sentFromTexts } from '../excursion-posters.js';
import type { WrittenPhoneOutcome } from '../customer-phone.js';
import { type RunUsage, type ToolCallRecord, usageOf } from '../ai-run-log.js';
import type { AiTurnRunLog } from '../ai-turn.js';
import {
  currentPlaced,
  findPlaced,
  latestPlaced,
  placeOffers,
  type ShownOffer,
} from '../conversation-offers.js';
import type { ActivePrompts } from '../prompts-store.js';
import { perRoom, sameRoomsOf } from '../room-search.js';

/*
 * The world of the test dialogues of `ai-eval` (stage 4, part 6): the conversations — voice
 * messages with their transcripts and photos with their descriptions too (stage 5, part 7) —, the
 * catalog, the search, the recheck of a lead, the knowledge base, the descriptions of the hotels
 * and the record of the passes — all in memory. The AI's turn
 * and its tools are the worker's own (AiTurn, AiTools), given these instead of the database, the
 * suppliers and WhatsApp: a run writes nothing to the tables of the platform, asks no supplier and
 * sends no message. Only the model is real.
 */

/** What `search_tours` finds in a dialogue: offers, none, or every supplier failed. */
export const EVAL_SUPPLIES = ['found', 'nothing', 'all_failed'] as const;
export type EvalSupply = (typeof EVAL_SUPPLIES)[number];
/**
 * What `find_hotel_tours` finds in a dialogue (stage 9, part 1): the hotel named and its offers on
 * the customer's dates; only on the nearest dates; none; several hotels of the name; no such hotel.
 */
export const EVAL_HOTEL_SUPPLIES = ['found', 'other_dates', 'none', 'several', 'unknown'] as const;
export type EvalHotelSupply = (typeof EVAL_HOTEL_SUPPLIES)[number];
/** The prices of the dates of a hotel the customer names: nobody could guess them. */
const EVAL_HOTEL_DATE_PRICES = [1_377, 1_318, 1_442] as const;
/**
 * The dates the hotels of a dialogue are sold on (stage 9, part 3): none — the first date of the
 * window; `new_year` — the 20th of December (the return before the New Year) and, dearer by
 * EVAL_NEW_YEAR_EXTRA, the 27th (the New Year in the trip), as the owner's dialogues had them — the
 * search over the New Year (stage 10, part 3: its windows) the 27th first; `before_new_year` —
 * every tour back on the 31st at the latest (stage 10, part 3: none holds the New Year). Stage 10,
 * part 16: none — a search of an occasion (`must_include`) sells on the first departure that holds
 * it; `occasion_missed` — on the first date of the window (none holds it).
 */
export const EVAL_DATES = ['new_year', 'before_new_year', 'occasion_missed'] as const;
export type EvalDates = (typeof EVAL_DATES)[number];
/** How much dearer a departure with the New Year in the trip is: a sum nobody could guess. */
export const EVAL_NEW_YEAR_EXTRA = 611;

/** What a dialogue finds beside its supply: the hotel named, the channel, the dates sold. */
export interface EvalDialogueMore {
  hotelSupply?: EvalHotelSupply;
  channel?: Channel;
  dates?: EvalDates;
  /**
   * The cities a country of the dialogue is sold from (stage 9, part 3); a country not here is
   * sold from every city. A country here other than Turkey has EVAL_THAILAND_HOTELS.
   */
  routes?: Readonly<Record<string, readonly string[]>>;
  /** The tours give the time of the flight there (stage 9, part 3: `listTime`). */
  flightTimes?: boolean;
  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */
  contents?: EvalContents;
  /**
   * The supplier's name of the tour of every hotel without one of its own (stage 10, part 47: the
   * kind of the flight — «а/к Air Astana block», «(GDS: Pegasus)»); none — none.
   */
  tour?: string;
  /** The hotels with few rooms, by their names (stage 10, part 47); none — rooms in all. */
  fewRooms?: readonly string[];
  /**
   * The hotels of the agency's list (stage 10, part 1), by their names: the mark of each and what
   * the agency says of it; none — no hotel of the dialogue is in it.
   */
  agencyHotels?: Readonly<
    Record<
      string,
      {
        mark: PriorityHotelMark;
        note: string;
        /** The line of the beach (stage 10, part 7); none — not known. */
        beachLine?: number;
      }
    >
  >;
  /**
   * The hotels of Turkey only the agency's own request finds (stage 10, part 2: the page of the
   * supplier has none of them): the AI's search has them besides the dialogue's, the panel's — not;
   * the request, the budget and the stars apply to them as to any.
   */
  agencyOffers?: readonly EvalHotel[];
  /**
   * The variant of each hotel studied for a family (stage 9, part 6), by the names of the hotels:
   * what the study says of the offer listed; none — no hotel was studied.
   */
  choices?: Readonly<Record<string, OfferChoice>>;
  /**
   * The hotels of Turkey of the dialogue (stage 9, part 7): `many` — EVAL_MANY_HOTELS, more than a
   * list holds, each with the time of its flight there; none — EVAL_HOTELS.
   */
  hotels?: 'many';
  /**
   * The catalog knows the region of each resort (stage 10, part 3: EVAL_REGIONS — every city and
   * resort a direction, the districts of Istanbul are Istanbul), and Turkey sells Istanbul too
   * (EVAL_ISTANBUL_HOTELS); none — no region, as before the first sync after migration 0054: no
   * direction is asked.
   */
  regions?: boolean;
  /** The hotels of Turkey of the dialogue besides its own (stage 10, part 4); none — none. */
  moreHotels?: readonly EvalHotel[];
  /**
   * Nothing is found from this city (stage 10, part 9): `full` — its flight of the dates has no
   * seats and a week after them it has (`emptyLook`); else no reason is known. `calendar` (stage
   * 10, part 95) — the night's calendar has no departure from it to any country, the other cities
   * depart weekly (`destinations.routesFrom`).
   */
  emptyFrom?: {
    city: string;
    full: boolean;
    calendar?: boolean;
    /**
     * Stage 10, part 102: a search of one day from this city (the nearest date with seats of
     * `emptyLook`) finds the hotels — the list of the nearest day shown at once.
     */
    nearestFound?: boolean;
  };
  /**
   * Tours of this many nights only (stage 10, part 15: Kompas from Bishkek to Phu Quoc on the 5th of
   * January sells 7 nights only): a search of other nights finds nothing; the near dates have the
   * departures of the customer's first date and of two and four days after, of these nights.
   */
  tripNights?: number;
  /**
   * The placements of the variants of a hotel (variantsOf: the room of the offer, then
   * EVAL_VARIANT_ROOMS), in their order (stage 10, part 92: «А есть с доп кроватью?»); none — the
   * offer's for each.
   */
  variantPlacements?: readonly string[];
  /** A date named exactly has a near date cheaper, three days after (stage 10, part 15). */
  nearCheaper?: boolean;
  /** The agency's excursion tours of Turkey (stage 10, part 97: evalExcursions); none — none. */
  excursions?: boolean;
  /** Stage 10, part 99: the tours with their posters, photos, PDFs and «Важно знать». */
  excursionPosters?: boolean;
}

/** How many days after today the first date of the excursion tours of a dialogue is (part 97). */
export const EVAL_EXCURSIONS_AFTER_DAYS = 10;
/** A date of the first tour this many days before today: passed, never named (part 97). */
export const EVAL_EXCURSION_PAST_DAYS = 3;

/**
 * The agency's excursion tours of a test dialogue (stage 10, part 97): EXCURSION_SAMPLES moved so
 * that their first date is EVAL_EXCURSIONS_AFTER_DAYS after `today` (the dialogues run any day),
 * their spacing kept; the first tour has a date EVAL_EXCURSION_PAST_DAYS before `today` too.
 */
export function evalExcursions(today: string, posters = false): ExcursionTourData[] {
  const first = EXCURSION_SAMPLES.flatMap((sample) => sample.dates.map(([day]) => day)).sort()[0]!;
  const shift = Math.round(
    (Date.parse(addDays(today, EVAL_EXCURSIONS_AFTER_DAYS)) - Date.parse(first)) / 86_400_000,
  );
  return EXCURSION_SAMPLES.map((sample, at) => ({
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b0${at + 1}`,
    name: sample.name,
    country: sample.country,
    route: sample.route,
    departureCity: sample.departureCity,
    nights: sample.nights,
    includes: sample.includes,
    arrivalFee: sample.arrivalFee,
    singleFee: sample.singleFee,
    program: sample.program,
    partner: sample.partner,
    note: sample.note,
    dates: [
      ...(at === 0
        ? [
            {
              departsOn: addDays(today, -EVAL_EXCURSION_PAST_DAYS),
              price: 449,
              currency: 'USD' as const,
            },
          ]
        : []),
      ...sample.dates.map(([day, price]) => ({
        departsOn: addDays(day, shift),
        price,
        currency: 'USD' as const,
      })),
    ],
    // Stage 10, part 99: the posters, the files, «Важно знать» and the fees of migration 0128.
    ...(posters ? evalPosters(sample.name, at, shift) : {}),
  }));
}

/** Where the files of the excursion tours of the dialogues are (stage 10, part 99): made up. */
const EVAL_FILES = 'https://amin.example/api/excursion-files';

/** The fees of the tours of migration 0128 (their PDFs): on arrival, of a single room. */
const EVAL_FEES: Readonly<Record<string, Pick<ExcursionTourData, 'arrivalFee' | 'singleFee'>>> = {
  'Великолепный век': {
    arrivalFee:
      '300 USD с человека, оплачивается гиду в первый день по приезду: ужины и входные билеты',
    singleFee: '200 USD',
  },
  'Стамбул - Каппадокия': {
    arrivalFee:
      '300 USD с человека, оплачивается гиду в первый день по приезду: ужины и входные билеты',
    singleFee: '200 USD',
  },
  'Бест-комби': { arrivalFee: null, singleFee: '250 USD' },
};

/**
 * The posters of a tour of the dialogues (stage 10, part 99): the owner's of migration 0130 moved as
 * the dates are, a photo each; «Важно знать» and the fees of the tour's PDF; the PDF of the
 * program. «Стамбул - Каппадокия» has no poster in the dialogues: its block of part 97 goes beside
 * the posters.
 */
function evalPosters(
  name: string,
  at: number,
  shift: number,
): Pick<ExcursionTourData, 'facts' | 'posters' | 'programFile' | 'arrivalFee' | 'singleFee'> {
  const fees = EVAL_FEES[name] ?? { arrivalFee: null, singleFee: null };
  if (name === 'Стамбул - Каппадокия') {
    return { ...fees, facts: EXCURSION_FACTS[name] ?? null, posters: [] };
  }
  return {
    ...fees,
    facts: EXCURSION_FACTS[name] ?? null,
    posters: EXCURSION_POSTER_SAMPLES.filter((poster) => poster.tour === name).map(
      (poster, index) => ({
        id: `eval-poster-${at}-${index}`,
        title: poster.title,
        text: poster.text,
        facts: poster.facts,
        startsOn: addDays(poster.startsOn, shift),
        endsOn: addDays(poster.endsOn, shift),
        photos: [
          {
            id: `eval-photo-${at}-${index}`,
            url: `${EVAL_FILES}/eval-photo-${at}-${index}`,
            mimeType: 'image/jpeg',
          },
        ],
      }),
    ),
    programFile: {
      id: `eval-program-${at}`,
      url: `${EVAL_FILES}/eval-program-${at}`,
      mimeType: 'application/pdf',
    },
  };
}

/** What the near date of `nearCheaper` is cheaper by (stage 10, part 15): nobody could guess it. */
export const EVAL_CHEAPER_BY = 143;
/** The price of the first date of `tripNights` (stage 10, part 15): nobody could guess it. */
export const EVAL_TRIP_PRICE = 1_233;

/** The price of the nearest date with seats of a full flight (stage 10, part 9): nobody could guess it. */
export const EVAL_NEAREST_PRICE = 1_187;

/**
 * What the offers of a dialogue are made of (stage 9, part 5): `block` — a block tour of Turkey,
 * its flights there and back with their times, an excursion included and two extras to pay for;
 * `gds` — a scheduled flight there (the package with the stand-ins of the supplier, no flight) and
 * a flight back as the live Bangkok tour of Kompas, no extras; `choice` — two flights there of the
 * same day to choose from, as the live Almaty — Sharm el-Sheikh tour of Kompas (stage 9, part 5b),
 * a flight back, no extras; `late` — Hainan (stage 10, part 6: the agency's correction 2): from
 * Bishkek a landing at 23:55 and the flight back at 08:00 — the first and the last day lost —,
 * from Almaty another tour by day; no extras.
 */
// Stage 10, part 41: `gala` — the block tour with a required New Year dinner (EVAL_GALA) and the
// extras to pay for; `nodinner` — the block tour whose supplier answers it has no extras.
// Stage 10, part 47: `excursions` — the block tour, the excursion of Sea Breeze Resort its Old Town
// Kemer, of the other hotels EVAL_CITY_TOUR.
// Stage 10, part 51: `gdsdraft` — a scheduled flight the monitor tells nothing of (no flight there
// or back), its flights read off the draft (evalDraftFlights, the world's `finalPrice`).
export const EVAL_CONTENTS = [
  'block',
  'gds',
  'choice',
  'late',
  'gala',
  'nodinner',
  'excursions',
  'gdsdraft',
] as const;
export type EvalContents = (typeof EVAL_CONTENTS)[number];

/** The paid extras of a block tour of the test dialogues: prices nobody could guess. */
export const EVAL_EXTRAS = [
  { group: 'Трансфер', name: 'TR: Ind: a/p AYT - hotel - a/p AYT', price: 63 },
  { group: 'VIP-услуга', name: 'KG: VIP-зал в аэропорту Манас — вылет', price: 95 },
] as const;

/** The required New Year dinner of `gala` (stage 10, part 41): a price nobody could guess. */
export const EVAL_GALA = {
  group: 'Другое',
  name: 'TR: NEW YEAR GALA DINNER',
  price: 175,
  required: true,
} as const;

/** The excursion of `excursions` but Sea Breeze Resort's (stage 10, part 47): made up. */
export const EVAL_CITY_TOUR =
  'Экскурсии: TR: TK Group Exc Antalya City Tour: Старый город+водопад Дюден+яхта (free, 6 ч)';

/** What an offer of a dialogue of `contents` is made of: the supplier's words, made up. */
export function evalContents(
  kind: EvalContents,
  offer: Pick<StoredOffer, 'checkIn' | 'nights' | 'hotelName' | 'currency'>,
  kgsRate: number | null,
  /** The city the offer departs from (stage 10, part 6: `late`). */
  departure = 'Бишкек',
): OfferContentsResponse {
  const back = addDays(offer.checkIn, offer.nights);
  const line = (
    what: PackageItem['kind'],
    name: string,
    from: string,
    to: string = from,
  ): PackageItem => ({ kind: what, name, dateFrom: from, dateTo: to, url: null, stopped: false });
  const gds = kind === 'gds' || kind === 'gdsdraft';
  const items: PackageItem[] = [
    line(
      'flight',
      gds ? 'GDS TUDA -> GDS OBRATNO, ECONOM' : 'Бишкек -> Анталия, ECONOM',
      offer.checkIn,
    ),
    line('transfer', 'Трансфер: TR: Group: a/p AYT - hotel - a/p AYT', offer.checkIn, back),
    line('hotel', offer.hotelName, offer.checkIn, back),
    line('insurance', 'Турция, Turkey (15000 EUR) Сакбол', offer.checkIn, back),
    ...(gds
      ? []
      : [
          line(
            'excursion',
            kind === 'excursions' && offer.hotelName !== 'Sea Breeze Resort'
              ? EVAL_CITY_TOUR
              : 'Экскурсии: TR: Group Exc Old Town Kemer (free, 4 ч)',
            offer.checkIn,
            back,
          ),
        ]),
    line('flight', gds ? 'GDS OBRATNO -> GDS TUDA, ECONOM' : 'Анталия -> Бишкек, ECONOM', back),
  ];
  const point = (town: string, code: string, time: string): FlightPoint => ({
    town,
    airport: null,
    code,
    terminal: null,
    time,
  });
  const leg = (
    date: string,
    number: string,
    from: FlightPoint,
    to: FlightPoint,
    dayShift: number,
  ): FlightLeg => ({
    date,
    number,
    airline: 'Eval Air',
    // Stage 10, part 51: the aircraft of the flights, as the supplier writes it.
    aircraft: 'AIRBUS A320',
    departure: from,
    arrival: to,
    arrivalDayShift: dayShift,
    seats: 'yes',
    baggageKg: 20,
    handBaggageKg: 8,
  });
  // Hainan (stage 10, part 6): from Bishkek late there and early back, from Almaty by day.
  if (kind === 'late') {
    const almaty = normalizeName(departure) === normalizeName('Алматы');
    const home = almaty ? { town: 'Алматы', code: 'ALA' } : { town: 'Бишкек', code: 'FRU' };
    const at = almaty
      ? {
          there: 'EV 3401',
          out: '07:40',
          lands: '14:30',
          back: 'EV 3402',
          leaves: '15:30',
          home: '19:20',
        }
      : {
          there: 'EV 3301',
          out: '17:35',
          lands: '23:55',
          back: 'EV 3302',
          leaves: '08:00',
          home: '13:10',
        };
    return {
      status: 'found',
      items: [
        line('flight', `${home.town} -> Санья, ECONOM`, offer.checkIn),
        line('transfer', 'Трансфер: CN: Group: a/p SYX - hotel - a/p SYX', offer.checkIn, back),
        line('hotel', offer.hotelName, offer.checkIn, back),
        line('insurance', 'Китай, China (30000 USD) Сакбол', offer.checkIn, back),
        line('flight', `Санья -> ${home.town}, ECONOM`, back),
      ],
      there: [
        leg(
          offer.checkIn,
          at.there,
          point(home.town, home.code, at.out),
          point('Санья', 'SYX', at.lands),
          0,
        ),
      ],
      back: [
        leg(
          back,
          at.back,
          point('Санья', 'SYX', at.leaves),
          point(home.town, home.code, at.home),
          0,
        ),
      ],
      extras: null,
    };
  }
  const flightBack = [
    leg(back, 'EV 7312', point('Анталия', 'AYT', '21:25'), point('Бишкек', 'FRU', '00:40'), 1),
  ];
  if (gds) {
    return {
      status: 'found',
      items,
      there: null,
      back: kind === 'gdsdraft' ? null : flightBack,
      extras: null,
    };
  }
  // Two flights there of the same day (stage 9, part 5b): the booking takes one of them.
  if (kind === 'choice') {
    return {
      status: 'found',
      items,
      there: null,
      thereOptions: [
        leg(
          offer.checkIn,
          'EV 7311',
          point('Бишкек', 'FRU', '04:15'),
          point('Анталия', 'AYT', '07:30'),
          0,
        ),
        {
          ...leg(
            offer.checkIn,
            'EJ 2207',
            point('Бишкек', 'FRU', '22:40'),
            point('Анталия', 'AYT', '01:55'),
            1,
          ),
          airline: 'Eval Jet',
        },
      ],
      back: flightBack,
      extras: null,
    };
  }
  return {
    status: 'found',
    items,
    there: [
      leg(
        offer.checkIn,
        'EV 7311',
        point('Бишкек', 'FRU', '04:15'),
        point('Анталия', 'AYT', '07:30'),
        0,
      ),
    ],
    back: flightBack,
    // Stage 10, part 41: `nodinner` — the supplier answers it has none; `gala` — a required New
    // Year dinner before the extras of the block tour.
    extras: (kind === 'nodinner'
      ? []
      : [...(kind === 'gala' ? [EVAL_GALA] : []), ...EVAL_EXTRAS]
    ).map((extra) => ({
      group: extra.group,
      name: extra.name,
      title: extra.name,
      price: extra.price,
      currency: offer.currency,
      priceKgs: kgsRate === null ? null : Math.round(extra.price * kgsRate * 100) / 100,
      required: 'required' in extra,
      dateFrom: 'required' in extra ? `${offer.checkIn.slice(0, 4)}-12-31` : offer.checkIn,
      dateTo: 'required' in extra ? `${offer.checkIn.slice(0, 4)}-12-31` : offer.checkIn,
      url: null,
    })),
  };
}

/**
 * The flights the booking finds for the draft of an offer of a dialogue of `gdsdraft` (stage 10,
 * part 51): made up; as the booking tells them — no airline, aircraft or baggage.
 */
export function evalDraftFlights(
  offer: Pick<StoredOffer, 'checkIn' | 'nights'>,
): Pick<OfferContentsResponse, 'there' | 'back'> {
  const point = (code: string, time: string): FlightPoint => ({
    town: null,
    airport: null,
    code,
    terminal: null,
    time,
  });
  const leg = (date: string, number: string, from: FlightPoint, to: FlightPoint): FlightLeg => ({
    date,
    number,
    airline: null,
    aircraft: null,
    departure: from,
    arrival: to,
    arrivalDayShift: 0,
    seats: 'unknown',
    baggageKg: null,
    handBaggageKg: null,
  });
  return {
    there: [leg(offer.checkIn, 'PC 761', point('FRU', '07:40'), point('AYT', '10:55'))],
    back: [
      leg(
        addDays(offer.checkIn, offer.nights),
        'PC 760',
        point('AYT', '13:20'),
        point('FRU', '21:55'),
      ),
    ],
  };
}

/** The time of the flight there of the tours of a dialogue of `flightTimes`: made up. */
export const EVAL_DEPARTURE_TIME = '01:40';

/** The hotels of Thailand of a dialogue of routes (stage 9, part 3): made up. */
export const EVAL_THAILAND_HOTELS = [
  {
    hotel: 'Andaman Bay Resort',
    resort: 'Пхукет',
    stars: 4,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_973,
    // The live names of the tours of Kompas (stage 10, part 32a: the task of 25.11).
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
  },
  {
    hotel: 'Patong Palm Hotel',
    resort: 'Пхукет',
    stars: 5,
    room: 'Superior',
    meal: 'BB',
    price: 2_461,
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
  },
] as const;
/** The country of Hainan in the world of the dialogues (stage 10, part 6). */
export const EVAL_CHINA = 'Китай';
/** The hotels of Hainan of a dialogue of routes of China (stage 10, part 6): made up. */
export const EVAL_HAINAN_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Yalong Pearl Hotel',
    resort: 'Санья',
    stars: 4,
    room: 'Superior',
    meal: 'BB',
    price: 1_266,
  },
  {
    hotel: 'Sanya Coral Bay Resort',
    resort: 'Санья',
    stars: 5,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_483,
  },
  {
    hotel: 'Haitang Garden Resort',
    resort: 'Санья',
    stars: 5,
    room: 'Garden View',
    meal: 'HB',
    price: 1_738,
  },
];
/** The country of the Emirates in the world of the dialogues (stage 10, part 17). */
export const EVAL_EMIRATES = 'ОАЭ';
/**
 * The hotels of Abu Dhabi of a dialogue of routes of the Emirates (stage 10, part 17: the agency's
 * task 8 — a hotel of Abu Dhabi on Kompas's tour to Sharjah, on request): made up.
 */
export const EVAL_EMIRATES_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Corniche Garden Hotel',
    resort: 'Абу-Даби',
    stars: 4,
    room: 'Deluxe',
    meal: 'BB',
    price: 2_387,
    tour: 'AE: Шарджа из Бишкека (Air Arabia)',
    onRequest: true,
  },
  {
    hotel: 'Saadiyat Pearl Resort',
    resort: 'Абу-Даби',
    stars: 5,
    room: 'Superior',
    meal: 'BB',
    price: 2_734,
    tour: 'AE: Абу-Даби из Бишкека (GDS: Etihad Airways)',
  },
];
/**
 * The hotels of Turkey of a dialogue of `hotels: 'many'` (stage 9, part 7): twelve, more than a list
 * holds, each with the time of its flight there — five of them in the deep of the night, the
 * cheapest among them; made up, at prices nobody could guess.
 */
export const EVAL_MANY_HOTELS = [
  {
    hotel: 'Kemer Pine Hotel',
    resort: 'Кемер',
    stars: 4,
    room: 'Standard',
    meal: 'AI',
    price: 1_047,
    time: '02:35',
  },
  {
    hotel: 'Side Garden Resort',
    resort: 'Сиде',
    stars: 4,
    room: 'Standard',
    meal: 'AI',
    price: 1_093,
    time: '10:20',
  },
  {
    hotel: 'Alanya Sunset Hotel',
    resort: 'Аланья',
    stars: 4,
    room: 'Standard',
    meal: 'AI',
    price: 1_129,
    time: '03:10',
  },
  {
    hotel: 'Belek Dune Resort',
    resort: 'Белек',
    stars: 4,
    room: 'Superior',
    meal: 'AI',
    price: 1_176,
    time: '11:45',
  },
  {
    hotel: 'Lara Coral Hotel',
    resort: 'Анталья',
    stars: 4,
    room: 'Standard',
    meal: 'UAI',
    price: 1_238,
    time: '01:55',
  },
  {
    hotel: 'Kemer Cedar Club',
    resort: 'Кемер',
    stars: 5,
    room: 'Standard',
    meal: 'AI',
    price: 1_301,
    time: '14:05',
  },
  {
    hotel: 'Side Marina Palace',
    resort: 'Сиде',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 1_367,
    time: '02:50',
  },
  {
    hotel: 'Alanya Crest Resort',
    resort: 'Аланья',
    stars: 5,
    room: 'Superior',
    meal: 'UAI',
    price: 1_429,
    time: '09:30',
  },
  {
    hotel: 'Belek Royal Gardens',
    resort: 'Белек',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 1_512,
    time: '13:20',
  },
  {
    hotel: 'Lara Grand Bay',
    resort: 'Анталья',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 1_586,
    time: '04:20',
  },
  {
    hotel: 'Kemer Riviera Palace',
    resort: 'Кемер',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 1_673,
    time: '15:10',
  },
  {
    hotel: 'Belek Imperial Resort',
    resort: 'Белек',
    stars: 5,
    room: 'Suite',
    meal: 'UAI',
    price: 1_759,
    time: '16:15',
  },
] as const;
/** A hotel of the test dialogues. */
export interface EvalHotel {
  hotel: string;
  resort: string;
  stars: number;
  room: string;
  meal: string;
  price: number;
  /** The time of the flight there of its tours (stage 9, part 7); none — the dialogue's. */
  time?: string;
  /** The supplier's name of its tour (`raw.tour`, stage 10, part 17); none — none. */
  tour?: string;
  /** Its hotel is on request (stage 10, part 17); none — there are places. */
  onRequest?: boolean;
  /** The placement of the supplier (`raw.placement`, stage 10, part 42); none — none. */
  placement?: string;
}
/** Names as spelled loosely, as the catalog reads them (looseName). */
const sameLoosely = (one: string, other: string): boolean => looseName(one) === looseName(other);

/** What the recheck of `create_lead` finds: the same price, a new one, or the offer gone. */
export const EVAL_RECHECKS = ['same', 'changed', 'unavailable'] as const;
export type EvalRecheck = (typeof EVAL_RECHECKS)[number];

/** The hotels of the test dialogues: made up, at prices nobody could guess. */
export const EVAL_HOTELS = [
  {
    hotel: 'Sea Breeze Resort',
    resort: 'Кемер',
    stars: 4,
    room: 'Standard',
    meal: 'AI',
    price: 1_234,
  },
  {
    hotel: 'Olive Coast Hotel',
    resort: 'Сиде',
    stars: 3,
    room: 'Standard',
    meal: 'BB',
    price: 876,
  },
  { hotel: 'Lara Sun Club', resort: 'Анталья', stars: 4, room: 'Family', meal: 'AI', price: 1_457 },
  {
    hotel: 'Palm Garden Hotel',
    resort: 'Аланья',
    stars: 5,
    room: 'Superior',
    meal: 'UAI',
    price: 1_689.5,
  },
  {
    hotel: 'Blue Lagoon Beach',
    resort: 'Белек',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 2_315,
  },
] as const;
/**
 * The regions of the resorts of the test dialogues in the catalog (stage 10, part 3: the directions
 * of a country), as Kompas names them: Alanya and Antalya in their own spelling, the districts of
 * Istanbul are Istanbul.
 */
export const EVAL_REGIONS: Readonly<Record<string, ResortRegion>> = {
  Кемер: { name: 'Кемер', latinName: 'Kemer' },
  Белек: { name: 'Белек', latinName: 'Belek' },
  Сиде: { name: 'Сиде', latinName: 'Side' },
  Аланья: { name: 'Алания', latinName: 'Alanya' },
  Анталья: { name: 'Анталия', latinName: 'Antalya' },
  Султанахмет: { name: 'Стамбул', latinName: 'Istanbul' },
  Таксим: { name: 'Стамбул', latinName: 'Istanbul' },
  Пхукет: { name: 'Пхукет', latinName: 'Phuket' },
  // Sri Lanka (stage 10, part 4): a region of each town, as its catalog has 37 of them.
  Унаватуна: { name: 'Галле', latinName: 'Galle' },
  Бентота: { name: 'Бентота', latinName: 'Bentota' },
  Негомбо: { name: 'Негомбо', latinName: 'Negombo' },
};
/** A country of the owner's list of those asked no direction (stage 10, part 4). */
export const EVAL_SRI_LANKA = 'Шри-Ланка';
/** Its hotels: one in each of three regions, made up, at prices nobody could guess. */
export const EVAL_SRI_LANKA_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Unawatuna Palm Villa',
    resort: 'Унаватуна',
    stars: 4,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_388,
  },
  {
    hotel: 'Bentota Reef Resort',
    resort: 'Бентота',
    stars: 4,
    room: 'Superior',
    meal: 'HB',
    price: 1_516,
  },
  {
    hotel: 'Negombo Lagoon Hotel',
    resort: 'Негомбо',
    stars: 5,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_744,
  },
];
/**
 * The hotels of Istanbul of a dialogue that sells it (stage 10, part 3: the owner's dialogue of
 * 2026-11-18 had 126 of them, cheaper than the coast): made up, at prices nobody could guess.
 */
export const EVAL_ISTANBUL_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Galata Lantern Hotel',
    resort: 'Султанахмет',
    stars: 4,
    room: 'Standard',
    meal: 'BB',
    price: 688,
  },
  {
    hotel: 'Bosphorus Tulip Inn',
    resort: 'Таксим',
    stars: 4,
    room: 'Standard',
    meal: 'BB',
    price: 731,
  },
  {
    hotel: 'Old Bazaar Suites',
    resort: 'Султанахмет',
    stars: 5,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_043,
  },
];
/**
 * The other rooms every hotel of the test dialogues has (stage 6, part 5e): the same hotel, dates
 * and party, dearer by a sum nobody could guess; the room of the offer itself comes first, at its
 * price.
 */
export const EVAL_VARIANT_ROOMS = [
  { room: 'Sea view', extra: 321 },
  { room: 'Family suite', extra: 644 },
] as const;
/** The country the hotels are in; the other countries of the catalog have none. */
export const EVAL_COUNTRY = 'Турция';
export const EVAL_DEPARTURES = ['Алматы', 'Бишкек', 'Ош'] as const;
export const EVAL_COUNTRIES = [
  'Вьетнам',
  'Египет',
  'Китай',
  'ОАЭ',
  'Таиланд',
  'Турция',
  'Шри-Ланка',
] as const;
/**
 * What the directions of the test dialogues sell (stage 9, part 1: `suggest_destinations`): a
 * departure every `every` days from the first date on, for half a year; packages on a block of
 * seats to the Emirates, Thailand, Vietnam and Egypt from Bishkek, to Hainan from Almaty (from
 * Bishkek — regular flights only, from the 31st of December), regular flights to Turkey.
 */
const EVAL_DIRECTIONS: readonly {
  departure: string;
  country: string;
  block: string | null;
  other: string | null;
  every: number;
  from?: string;
}[] = [
  {
    departure: 'Бишкек',
    country: 'ОАЭ',
    block: 'AE: Дубай из Бишкека (BLOCK: Flydubai)',
    other: null,
    every: 7,
  },
  {
    departure: 'Бишкек',
    country: 'Таиланд',
    block: 'TH: Пхукет из Бишкека (BLOCK: Air Astana)',
    other: null,
    every: 7,
  },
  {
    departure: 'Бишкек',
    country: 'Вьетнам',
    block: 'VN: Фукуок из Бишкека (BLOCK: SCAT)',
    other: null,
    every: 7,
  },
  {
    departure: 'Бишкек',
    country: 'Египет',
    block: 'EG: Шарм-эль-Шейх из Бишкека (BLOCK: Red Sea)',
    other: null,
    every: 7,
  },
  {
    departure: 'Алматы',
    country: 'Китай',
    block: 'HN: Санья из Алматы (BLOCK: Air Astana)',
    other: null,
    every: 7,
  },
  {
    departure: 'Бишкек',
    country: 'Китай',
    block: null,
    other: 'HN: Санья из Бишкека (GDS: China Southern)',
    every: 7,
    from: '12-31',
  },
  {
    departure: 'Бишкек',
    country: 'Турция',
    block: null,
    other: 'TR: Анталья из Бишкека (GDS: Pegasus Airlines)',
    every: 2,
  },
];
export const EVAL_MEALS = ['AI', 'BB', 'FB', 'HB', 'RO', 'UAI'] as const;
/** The supplier of the test offers (the model never sees it). */
const EVAL_SUPPLIER = 'eval';

/** The page of a test hotel at Booking.com, made up (stage 6, part 5g: the checks of the list). */
export const evalHotelLink = (hotel: string): string =>
  `https://www.booking.com/hotel/tr/${hotel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
/** A link of a tour as long as the ones of Kompas, made up: it must never reach the customer. */
const evalTourLink = (offer: StoredOffer): string =>
  `https://kompastour.com/kg/rus/tours/turkey/${offer.hotelExternalId}/?tours_from_id=1&tour_id=0x${'0'.repeat(300)}`;
/** The links of the hotels of the test dialogues (HotelLinks's `linkFor`): made up. */
export const EVAL_HOTEL_LINKS: Pick<HotelLinks, 'linkFor'> = {
  linkFor: (offer) =>
    Promise.resolve({ hotel: evalHotelLink(offer.hotelName), tour: evalTourLink(offer) }),
};

/** The new price a recheck finds in a dialogue of `changed`: 7 % more, in whole dollars. */
export const changedPrice = (price: number): number => Math.round(price * 1.07);

/** A price as the customer and the model may write it: no spaces, one case (as AiLeads compares). */
const moneyKey = (price: string): string => price.replace(/\s/g, '').toUpperCase();
const sameName = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase('ru') === b.trim().toLocaleLowerCase('ru');
const known = (name: string, names: readonly string[]): boolean =>
  names.some((candidate) => sameName(candidate, name));

/** A voice message's transcript or a photo's description, as the worker would have made it. */
export interface EvalMedia {
  voice?: string | undefined;
  photo?: string | undefined;
}

/** A file stored and its text made, as the history reads it (a photo's PhotoState is the same). */
const ready = (text: string): VoiceState => ({
  file: 'stored',
  extract: 'done',
  text,
  error: null,
});

/** A lead made in a dialogue: what `exists` says of it. */
interface EvalLead {
  leadId: string;
  price: number;
  currency: string;
}

/**
 * One test dialogue: its messages, the offers it was shown under their numbers — placed in lists
 * by their searches, as a customer's are (stage 6, part 5d) —, its leads.
 */
export class EvalDialogue {
  readonly id = randomUUID();
  readonly customerId = randomUUID();
  /** Oldest first. */
  readonly #messages: HistoryMessage[] = [];
  readonly #shown = new Map<number, StoredOffer & { number: number; shownAt?: Date }>();
  readonly #leads = new Map<string, EvalLead>();
  #clock: number;
  /** The showings: the latest marks its offers' list the current one (stage 6, part 5g). */
  #showings = 0;
  /**
   * A lead took a phone the customer wrote (stage 10, part 26), or a handoff did (part 28): the
   * turns know it then.
   */
  phoneGiven = false;
  /** The replies of the AI that asked for the phone, the lists not counted (stage 10, part 55). */
  phoneAsks = 0;

  constructor(
    readonly supply: EvalSupply,
    readonly recheck: EvalRecheck,
    start: Date,
    /** The prompts of this dialogue's turns; none — the world's. */
    readonly prompts?: ActivePrompts,
    /** What `find_hotel_tours` finds, and the channel of the conversation (stage 9, part 1). */
    readonly more: EvalDialogueMore = {},
  ) {
    this.#clock = start.getTime();
  }

  get hotelSupply(): EvalHotelSupply {
    return this.more.hotelSupply ?? 'found';
  }

  get channel(): Channel {
    return this.more.channel ?? 'whatsapp';
  }

  /**
   * The customer writes `text` (a voice message has none, a photo — its caption or none); `media`
   * — the transcript of a voice message or the description of a photo, ready (stage 5, part 7:
   * neither the recognition nor the description is called); none — the plain mark of the file.
   */
  write(text: string | null, type: Message['type'] = 'text', media: EvalMedia = {}): void {
    this.#add('customer', text, type, media);
  }

  /** The AI's reply goes out. */
  answer(text: string): void {
    // A reply that asks for the phone, as AiLeads.phoneAsks counts it (stage 10, part 55).
    if (!/^№\d+ /mu.test(text) && new RegExp(PHONE_ASKED, 'iu').test(text)) this.phoneAsks += 1;
    this.#add('ai', text, 'text');
  }

  /**
   * `ms` pass before the next message (stage 10, part 30: the customer came back days later): the
   * messages so far are moved that much earlier, so the next one is now and the pause before it.
   */
  pause(ms: number): void {
    for (const [at, message] of this.#messages.entries()) {
      this.#messages[at] = { ...message, occurredAt: new Date(message.occurredAt.getTime() - ms) };
    }
  }

  /** The last `limit` messages, newest first (as the database reads them). */
  history(limit: number): HistoryMessage[] {
    return this.#messages.slice(-limit).reverse();
  }

  get aiReplied(): boolean {
    return this.#messages.some((message) => message.author === 'ai');
  }

  /** The numbers the reply may name: the places in the lists shown, and the numbers underneath. */
  shownNumbers(): Set<number> {
    return new Set(this.#placed().flatMap((offer) => [offer.index, offer.number]));
  }

  /** The numbers of `offers`, giving the next ones to those shown for the first time. */
  number(offers: readonly StoredOffer[]): Map<string, number> {
    const numbers = new Map<string, number>();
    const shownAt = new Date((this.#showings += 1));
    for (const [number, offer] of this.#shown) numbers.set(offer.id, number);
    for (const offer of offers) {
      const known = numbers.get(offer.id);
      const number = known ?? this.#shown.size + 1;
      this.#shown.set(number, { ...(this.#shown.get(number) ?? offer), number, shownAt });
      numbers.set(offer.id, number);
    }
    return numbers;
  }

  /** The current list: the one shown last. */
  current(): ShownOffer[] {
    return currentPlaced(this.#placed());
  }

  /** Every offer shown, placed in its list (ConversationOffers.all; stage 10, part 92). */
  all(): ShownOffer[] {
    return this.#placed();
  }

  /** The offer under `label` in `list` (null — the current list), or by its old number (`T3`). */
  find(label: string, list: number | null = null): ShownOffer | undefined {
    return findPlaced(this.#placed(), label, list);
  }

  /** The offers of the turn's message: the current list first (latestPlaced). */
  latest(limit: number): ShownOffer[] {
    return latestPlaced(this.#placed(), limit);
  }

  /** The offers shown, placed in their lists by their searches. */
  #placed(): ShownOffer[] {
    return placeOffers([...this.#shown.values()]);
  }

  leadOf(offerId: string): EvalLead | undefined {
    return this.#leads.get(offerId);
  }

  addLead(offerId: string, lead: EvalLead): void {
    this.#leads.set(offerId, lead);
  }

  #add(
    author: 'customer' | 'ai',
    text: string | null,
    type: Message['type'],
    media: EvalMedia = {},
  ): void {
    this.#clock += 1_000;
    this.#messages.push({
      id: randomUUID(),
      author,
      type,
      text,
      occurredAt: new Date(this.#clock),
      editedAt: null,
      ...(media.voice === undefined ? {} : { voice: ready(media.voice) }),
      ...(media.photo === undefined ? {} : { photo: ready(media.photo) }),
    });
  }
}

export interface EvalWorldOptions {
  /** The active prompts the turns are built with. */
  prompts: ActivePrompts;
  /** Som per dollar for the reference price (`business.kgsRates`); null — none. */
  kgsRate: number | null;
  now: () => Date;
  /** The directions not sold now (the setting, as in a real turn: stage 6, part 5l). */
  stoppedDestinations?: StopList | null;
}

/** The supplier of the offers the rooms of a company are put together from (stage 10, part 13). */
const EVAL_ROOMS_SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e99';

/**
 * The services a turn and its tools use, over the test dialogues: SearchService (`search`),
 * SearchOptionsService (`options`), ConversationOffers (`number`, `find`), AiLeads (`create`),
 * HotelVariants (`variantsOf`, stage 6, part 5e) and AiContextBuilder (`build`). The search
 * answers from EVAL_HOTELS by the request — it refuses a first date that has passed and names it
 * does not know, as the real one does — or, as the dialogue says, finds nothing or has every
 * supplier fail; the variants of a hotel are its room and EVAL_VARIANT_ROOMS as a search of their
 * own, or the failure of the supplier.
 */
export class EvalWorld {
  readonly #dialogues = new Map<string, EvalDialogue>();
  readonly #offers = new Map<string, StoredOffer>();
  /** The city of the departure of each search, by its id (the head of a list of variants). */
  readonly #departures = new Map<string, string>();
  /** The dates of the departure of each search, by its id (the prices of its dates). */
  readonly #windows = new Map<string, { from: string; to: string }>();
  /** What the agency says of a hotel of a search, by `<search id>\n<hotel>` (stage 10, part 1). */
  readonly #agencyNotes = new Map<string, string>();
  /** The hotels `find_hotel_tours` found, by their keys (stage 9, part 1). */
  readonly #hotels = new Map<string, HotelCandidate>();
  /** The questions for the manager of each conversation (stage 10, part 90). */
  readonly #questions = new Map<string, number>();
  /** The dialogue whose turn runs: the one the hotel finder answers for (it is given no dialogue). */
  #active: EvalDialogue | undefined;
  /** The day the excursion tours were last read for (stage 10, part 97). */
  #excursionsDay: string | undefined;

  constructor(private readonly config: EvalWorldOptions) {}

  /**
   * A new dialogue; `prompts` — its own, in place of the world's (the agency's rules of a test);
   * `more` — what `find_hotel_tours` finds in it and its channel (stage 9, part 1).
   */
  dialogue(
    supply: EvalSupply,
    recheck: EvalRecheck,
    prompts?: ActivePrompts,
    more: EvalDialogueMore = {},
  ): EvalDialogue {
    const dialogue = new EvalDialogue(supply, recheck, this.config.now(), prompts, more);
    this.#dialogues.set(dialogue.id, dialogue);
    return dialogue;
  }

  /**
   * The hotel the customer names (HotelFinder's `find`, stage 9, part 1), as the dialogue whose
   * turn runs says: none (`unknown`); two of the name (`several`); else one — a hotel of the test
   * dialogues when the name is one of theirs, or a made-up hotel of that name in Kemer.
   */
  /**
   * The calendar of the directions of the test dialogues (DestinationCalendar's `forWindow`, stage
   * 9, part 1): EVAL_DIRECTIONS over half a year from the world's today, ordered as the real one.
   */
  readonly destinations: Pick<DestinationCalendar, 'forWindow' | 'routesFrom'> = {
    // Stage 10, part 95: the routes of the night's read of a dialogue whose `emptyFrom` city has
    // no departure in the calendar (`calendar`): none from it, weekly from the other cities, of the
    // countries its `routes` sell from them, read now; else none known (the search goes as before).
    routesFrom: (cities) => {
      const more = this.#active?.more;
      const empty = more?.emptyFrom;
      if (empty?.calendar !== true) return Promise.resolve([]);
      const now = new Date();
      const today = dateIn(SEARCH_TIME_ZONE, now);
      const weekly = Array.from({ length: 26 }, (_, week) => addDays(today, 1 + week * 7));
      const soldFrom = (country: string): readonly string[] =>
        Object.entries(more?.routes ?? {}).find(([name]) => sameLoosely(name, country))?.[1] ??
        EVAL_DEPARTURES;
      return Promise.resolve(
        cities.flatMap((city) =>
          EVAL_COUNTRIES.filter((country) =>
            soldFrom(country).some((one) => sameLoosely(one, city)),
          ).map((country) => ({
            departure: city,
            country,
            // Final review of part 95: the city has a route with days ahead — a night's read that
            // gave nothing at all is not believed; so only the countries the dialogue names empty.
            dates:
              sameLoosely(city, empty.city) &&
              Object.keys(more?.routes ?? {}).some((name) => sameLoosely(name, country))
                ? []
                : weekly,
            checkedAt: now,
          })),
        ),
      );
    },
    forWindow: (window) => {
      const today = dateIn(SEARCH_TIME_ZONE, this.config.now());
      const rows: DestinationRow[] = EVAL_DIRECTIONS.map((direction) => {
        // The first date of a direction that starts later: its day this year, or the next.
        const thisYear = `${today.slice(0, 4)}-${direction.from ?? '01-01'}`;
        const start =
          direction.from === undefined
            ? today
            : thisYear >= today
              ? thisYear
              : `${Number(today.slice(0, 4)) + 1}-${direction.from}`;
        const dates: string[] = [];
        for (let day = 1; day <= 183; day += direction.every) {
          const date = addDays(today, day);
          if (date >= start) dates.push(date);
        }
        return {
          departure: direction.departure,
          country: direction.country,
          blockTours: direction.block === null ? [] : [direction.block],
          otherTours: direction.other === null ? [] : [direction.other],
          blockDates: direction.block === null ? [] : dates,
          dates,
        };
      });
      return Promise.resolve(destinationsInWindow(rows, window));
    },
  };

  /**
   * The cities a country is sold from (SearchService's `departuresTo`, stage 9, part 3): those of
   * the routes of the dialogue whose turn runs, else every city of the world.
   */
  departuresTo(country: string): Promise<string[]> {
    if (!EVAL_COUNTRIES.some((name) => sameLoosely(name, country))) return Promise.resolve([]);
    const routed = Object.entries(this.#active?.more.routes ?? {}).find(([name]) =>
      sameLoosely(name, country),
    );
    return Promise.resolve([...(routed?.[1] ?? EVAL_DEPARTURES)]);
  }

  /**
   * Why a search of the test dialogues found nothing (SearchService's `emptyLook`, stage 10, part
   * 9): from the `emptyFrom` city of the dialogue whose turn runs, its flight full — the first date
   * of the window has no seats, a week after its last date has, at EVAL_NEAREST_PRICE; else nothing.
   */
  emptyLook(query: SearchQuery): Promise<EmptyLook> {
    const empty = this.#active?.more.emptyFrom;
    if (empty === undefined || !empty.full || !sameLoosely(empty.city, query.departure)) {
      return Promise.resolve({ noSeats: [], nearest: [] });
    }
    return Promise.resolve({
      noSeats: [query.checkIn.from],
      nearest: [
        {
          checkIn: addDays(query.checkIn.to, 7),
          nights: query.nights.from,
          price: EVAL_NEAREST_PRICE,
          currency: 'USD',
          priceKgs: null,
        },
      ],
    });
  }

  /**
   * The cheapest price of each date near a search of the test dialogues (SearchService's
   * `nearDates`, stage 10, part 15): of `tripNights` — the first date of the customer's and two and
   * four days after, at EVAL_TRIP_PRICE and more, when the nights asked hold them; a date named
   * exactly — two days before and three after it at the price of its cheapest offer and more, or
   * less by EVAL_CHEAPER_BY (`nearCheaper`); a window — not to be had (the dates of the offers
   * found, as before); nothing from a city of `emptyFrom` or a dialogue that finds nothing.
   */
  async nearDates(
    query: SearchQuery,
    searched: readonly SearchSupplierStatus[],
    ask: NearDatesAsk,
  ): Promise<NearDatesResult | undefined> {
    const rows = await this.#nearRows(query, searched, ask);
    return rows === undefined ? undefined : { rows, requests: 0 };
  }

  #nearRows(
    query: SearchQuery,
    _searched: readonly SearchSupplierStatus[],
    ask: NearDatesAsk,
  ): Promise<NearestDate[] | undefined> {
    const dialogue = this.#active;
    const more = dialogue?.more ?? {};
    const day = query.checkIn.from;
    const at = (days: number, price: number, nights: number): NearestDate => ({
      checkIn: addDays(day, days),
      nights,
      price,
      currency: 'USD',
      priceKgs: null,
    });
    if (
      dialogue?.supply !== 'found' ||
      (more.emptyFrom !== undefined && sameLoosely(more.emptyFrom.city, query.departure))
    ) {
      return Promise.resolve([]);
    }
    const trip = more.tripNights;
    if (trip !== undefined) {
      if (ask.nights.from > trip || ask.nights.to < trip) return Promise.resolve([]);
      return Promise.resolve([
        at(0, EVAL_TRIP_PRICE, trip),
        at(2, EVAL_TRIP_PRICE + 78, trip),
        at(4, EVAL_TRIP_PRICE + 169, trip),
      ]);
    }
    if (query.checkIn.from !== query.checkIn.to) return Promise.resolve(undefined);
    const prices = [...this.#offers.values()]
      .filter((offer) => offer.checkIn === day)
      .map((offer) => offer.price);
    const base = prices.length === 0 ? EVAL_TRIP_PRICE : Math.min(...prices);
    const nights = ask.nights.from;
    return Promise.resolve([
      at(-2, base + 67, nights),
      at(0, base, nights),
      at(3, more.nearCheaper === true ? base - EVAL_CHEAPER_BY : base + 41, nights),
    ]);
  }

  /**
   * The countries a place is in (SearchService's `countriesOfPlace`, stage 10, part 7): Hainan and
   * the resorts of the hotels of the world, by their countries; none of a country's own name.
   */
  countriesOfPlace(place: string): Promise<string[]> {
    if (EVAL_COUNTRIES.some((name) => sameLoosely(name, place))) return Promise.resolve([]);
    const places: readonly (readonly [string, string])[] = [
      ['о. Хайнань', EVAL_CHINA],
      ...EVAL_HAINAN_HOTELS.map((hotel) => [hotel.resort, EVAL_CHINA] as const),
      ...EVAL_HOTELS.map((hotel) => [hotel.resort, EVAL_COUNTRY] as const),
      ...EVAL_THAILAND_HOTELS.map((hotel) => [hotel.resort, 'Таиланд'] as const),
      ...EVAL_SRI_LANKA_HOTELS.map((hotel) => [hotel.resort, EVAL_SRI_LANKA] as const),
      ...EVAL_EMIRATES_HOTELS.map((hotel) => [hotel.resort, EVAL_EMIRATES] as const),
    ];
    const countries = places
      .filter(([name]) => namesPlace(place, [name]))
      .map(([, country]) => country);
    return Promise.resolve([...new Set(countries)].sort());
  }

  /**
   * The final price of the test dialogues (OfferFinalPrice's `forOffer`, stage 10, part 51): the
   * total of the list, as without a draft; a dialogue of `gdsdraft` — a scheduled flight, with its
   * flights read off the draft when they are asked.
   */
  readonly finalPrice: Pick<OfferFinalPrice, 'forOffer'> = {
    forOffer: (offer, charges, options) => {
      const final: FinalPrice = {
        total: charges.total,
        currency: charges.currency,
        source: 'sum',
        reason: 'off',
        listTotal: charges.total,
      };
      const stored = this.#offers.get(offer.id);
      if (this.#active?.more.contents !== 'gdsdraft' || stored === undefined) {
        return Promise.resolve(final);
      }
      return Promise.resolve({
        ...final,
        reason: 'gds',
        ...(options?.flights === true ? { flights: evalDraftFlights(stored) } : {}),
      });
    },
  };

  /**
   * What an offer is made of (OfferContents' `forOffer`, stage 9, part 5), as the dialogue whose
   * turn runs says (`contents`); none — not asked.
   */
  readonly contents: Pick<OfferContents, 'forOffer' | 'listFlights' | 'listFacts'> = {
    forOffer: (offer) => Promise.resolve(this.#contentsOf(offer)),
    // The flights of a list (stage 10, part 6): of the dialogue's tour, every offer of it.
    listFlights: (offers) => Promise.resolve(this.#listFlightsOf(offers)),
    // What a list is made of (stage 10, part 32a): those flights and the package of each offer.
    listFacts: (offers) => Promise.resolve(this.#listFactsOf(offers)),
  };

  /**
   * What a list is made of (OfferContents' `listFacts`, stage 10, part 32a): the flights of the
   * dialogue's tour (#listFlightsOf) and the package of each offer as `forOffer` gives it; nothing
   * without `contents`.
   */
  #listFactsOf(offers: readonly FlightsOffer[]): ListFacts {
    const flights = this.#listFlightsOf(offers);
    const items = new Map<string, PackageItem[]>();
    // The required extras and the total of each offer (stage 10, part 41), as OfferContents makes them.
    const charges = new Map<string, OfferCharges>();
    for (const offer of offers) {
      const contents = this.#contentsOf(offer);
      if (contents.status === 'found' && contents.items !== null) {
        items.set(offer.id, contents.items);
      }
      const stored = this.#offers.get(offer.id);
      if (contents.status === 'found' && stored !== undefined) {
        charges.set(
          offer.id,
          offerCharges({
            price: stored.price,
            currency: stored.currency,
            rooms: [contents.extras],
            items: contents.items,
            overNewYear: spansNewYear(stored.checkIn, stored.nights),
          }),
        );
      }
    }
    return {
      groups: flights === undefined ? [] : [flights],
      items,
      ...(charges.size === 0 ? {} : { charges }),
    };
  }

  #contentsOf(offer: ContentsOffer): OfferContentsResponse {
    const kind = this.#active?.more.contents;
    const stored = this.#offers.get(offer.id);
    if (kind === undefined || stored === undefined) {
      return { status: 'off', items: null, there: null, back: null, extras: null };
    }
    return evalContents(kind, stored, this.config.kgsRate, this.#departures.get(stored.searchId));
  }

  /**
   * The flights of a list (OfferContents' `listFlights`, stage 10, part 6): one tour a search in the
   * world of the dialogues — every offer of it shown has the flights of the first; none without
   * `contents`.
   */
  #listFlightsOf(offers: readonly FlightsOffer[]): ListFlights | undefined {
    const kind = this.#active?.more.contents;
    const known = offers.filter((offer) => this.#offers.has(offer.id));
    const first = known[0] === undefined ? undefined : this.#offers.get(known[0].id);
    if (kind === undefined || first === undefined) return undefined;
    const contents = evalContents(
      kind,
      first,
      this.config.kgsRate,
      this.#departures.get(first.searchId),
    );
    return {
      offerIds: known.map((offer) => offer.id),
      flights: {
        there: contents.there,
        back: contents.back,
        ...(contents.thereOptions === undefined ? {} : { thereOptions: contents.thereOptions }),
        ...(contents.backOptions === undefined ? {} : { backOptions: contents.backOptions }),
      },
      checkIn: first.checkIn,
      checkOut: addDays(first.checkIn, first.nights),
    };
  }

  readonly hotelFinder: Pick<HotelFinder, 'find'> = {
    find: (name) => Promise.resolve(this.#findHotel(name)),
  };

  #findHotel(name: string): HotelCandidate[] {
    const supply = this.#active?.hotelSupply ?? 'found';
    if (supply === 'unknown') return [];
    const said = name.trim().replace(/\s+/gu, ' ');
    const candidate = (hotel: string, resort: string, stars: number, exact: boolean) => {
      const slug = normalizeName(hotel).replace(/[^\p{L}\p{N}]+/gu, '-');
      const found: HotelCandidate = {
        key: `${EVAL_SUPPLIER}:${slug}`,
        name: hotel,
        stars: `${stars}*`,
        resort,
        country: EVAL_COUNTRY,
        at: [{ supplierId: EVAL_SUPPLIER, hotelExternalId: slug }],
        exact,
      };
      this.#hotels.set(found.key, found);
      return found;
    };
    if (supply === 'several') {
      return [
        candidate(`${said} Beach Resort`, 'Кемер', 5, false),
        candidate(`${said} Premium Belek`, 'Белек', 5, false),
      ];
    }
    const known = EVAL_HOTELS.find((hotel) =>
      normalizeName(hotel.hotel).includes(normalizeName(said)),
    );
    return [
      known === undefined
        ? candidate(`${said} Resort`, 'Кемер', 5, true)
        : candidate(known.hotel, known.resort, known.stars, true),
    ];
  }

  search(query: SearchQuery, options: SearchOptions = {}): Promise<AiSearchResponse> {
    const now = this.config.now();
    if (query.checkIn.from < dateIn(SEARCH_TIME_ZONE, now)) {
      return Promise.reject(
        new SearchQueryError([
          { path: ['checkIn', 'from'], code: 'too_small', message: 'The first date has passed' },
        ]),
      );
    }
    const unknown = (
      field: 'departure' | 'country' | 'resorts' | 'meals',
      values: string[],
      names: readonly string[],
    ): Promise<SearchResponse> =>
      Promise.resolve({ kind: 'unknown', field, values, options: [...names] });
    if (!known(query.departure, EVAL_DEPARTURES)) {
      return unknown('departure', [query.departure], EVAL_DEPARTURES);
    }
    if (!EVAL_COUNTRIES.some((name) => sameLoosely(name, query.country))) {
      return unknown('country', [query.country], EVAL_COUNTRIES);
    }
    const dialogue = this.#dialogue(options.conversationId);
    const routed = Object.entries(dialogue.more.routes ?? {}).find(([country]) =>
      sameLoosely(country, query.country),
    );
    // Not sold from this city in this dialogue (stage 9, part 3): as the real catalog answers.
    if (routed !== undefined && !known(query.departure, routed[1])) {
      return unknown('country', [query.country], EVAL_COUNTRIES);
    }
    const sold: readonly EvalHotel[] = sameLoosely(query.country, EVAL_SRI_LANKA)
      ? EVAL_SRI_LANKA_HOTELS
      : routed !== undefined && !sameLoosely(routed[0], EVAL_COUNTRY)
        ? sameLoosely(routed[0], EVAL_CHINA)
          ? EVAL_HAINAN_HOTELS
          : sameLoosely(routed[0], EVAL_EMIRATES)
            ? EVAL_EMIRATES_HOTELS
            : EVAL_THAILAND_HOTELS
        : [
            ...(dialogue.more.hotels === 'many' ? EVAL_MANY_HOTELS : EVAL_HOTELS),
            // Istanbul besides the resorts of the coast (stage 10, part 3).
            ...(dialogue.more.regions === true ? EVAL_ISTANBUL_HOTELS : []),
            // The dialogue's hotels besides (stage 10, part 4).
            ...(dialogue.more.moreHotels ?? []),
          ];
    // A country of hotels of its own, not Turkey's (stage 9, part 3; stage 10, part 4).
    const elsewhere =
      sold === EVAL_THAILAND_HOTELS ||
      sold === EVAL_SRI_LANKA_HOTELS ||
      sold === EVAL_HAINAN_HOTELS ||
      sold === EVAL_EMIRATES_HOTELS;
    const resorts = [...new Set(sold.map((hotel) => hotel.resort))].sort();
    const strangeResorts = query.resorts.filter((resort) => !known(resort, resorts));
    if (strangeResorts.length > 0) return unknown('resorts', strangeResorts, resorts);
    const strangeMeals = query.meals.filter((meal) => !known(meal, EVAL_MEALS));
    if (strangeMeals.length > 0) return unknown('meals', strangeMeals, EVAL_MEALS);

    if (options.hotel !== undefined) return this.#hotelSearch(query, options, dialogue, now);
    const supplier: SearchSupplierStatus = {
      supplier: EVAL_SUPPLIER,
      name: 'Eval',
      outcome: dialogue.supply === 'all_failed' ? 'failed' : 'ok',
      requests: 1,
      offers: 0,
      narrowed: false,
      error: dialogue.supply === 'all_failed' ? 'timeout' : null,
      busy: false,
      skipReason: null,
    };
    // The hotels the agency's own request finds (stage 10, part 2): in the AI's search only.
    const agencyOnly =
      options.forAi === true && !elsewhere ? (dialogue.more.agencyOffers ?? []) : [];
    // Nothing from the city of the dialogue's `emptyFrom` (stage 10, part 9); a search of one day
    // with `nearestFound` finds the hotels (stage 10, part 102).
    const emptyHere =
      dialogue.more.emptyFrom !== undefined &&
      sameLoosely(dialogue.more.emptyFrom.city, query.departure) &&
      !(dialogue.more.emptyFrom.nearestFound === true && query.checkIn.from === query.checkIn.to);
    const flight = options.forAi === true ? airlineAsked(options.airline) : null;
    const seenHotels = new Set(
      [...this.#offers.values()]
        .filter((offer) => options.excludeHotels?.has(offerHotelKey(offer)) === true)
        .map((offer) => offer.hotelName),
    );
    const hotels: readonly EvalHotel[] =
      dialogue.supply !== 'found' ||
      emptyHere ||
      (!sameName(query.country, EVAL_COUNTRY) && !elsewhere) ||
      // Tours of `tripNights` only (stage 10, part 15).
      (dialogue.more.tripNights !== undefined &&
        (query.nights.from > dialogue.more.tripNights ||
          query.nights.to < dialogue.more.tripNights))
        ? []
        : [...sold, ...agencyOnly]
            .filter(
              (hotel) =>
                (query.resorts.length === 0 || known(hotel.resort, query.resorts)) &&
                (query.meals.length === 0 || known(hotel.meal, query.meals)) &&
                (query.stars.length === 0 || query.stars.includes(hotel.stars)) &&
                this.#withinBudget(hotel.price, query.budget) &&
                // The airline the customer named (stage 10, part 93): the tours of it only.
                (flight === null || tourFlies(hotel.tour ?? dialogue.more.tour, flight.keys)),
            )
            .sort((a, b) => a.price - b.price);
    // «На Новый год» with the dates that cannot hold it (in January) is none (stage 10, part 3).
    const newYear = options.newYear === true && canSpanNewYear(query.checkIn, query.nights);
    // Any days the trip must hold (stage 10, part 16), as the real search takes them.
    const occasion =
      options.occasion !== undefined &&
      canHoldOccasion(query.checkIn, query.nights, options.occasion)
        ? options.occasion
        : undefined;
    const searchId = randomUUID();
    this.#departures.set(searchId, query.departure);
    this.#windows.set(searchId, query.checkIn);
    // Without the offers of no meal (stage 10, part 42), as the AI's search: unless the customer
    // asked for them, or there is nothing else.
    const dropsMeal =
      options.forAi === true && options.withRoomOnly !== true && !asksRoomOnly(query.meals);
    const meals = dropRoomOnly(hotels.map((hotel) => ({ ...hotel, raw: {} })));
    const withMeal: readonly EvalHotel[] = dropsMeal ? meals.kept : hotels;
    const offers = withMeal.map((hotel, index) => {
      const sold = this.#soldOn(dialogue, query, newYear, occasion);
      const made = this.#offer(
        { ...hotel, price: hotel.price + sold.extra },
        {
          ...query,
          checkIn: { from: sold.date, to: sold.date },
          ...(dialogue.more.tripNights === undefined
            ? {}
            : { nights: { from: dialogue.more.tripNights, to: dialogue.more.tripNights } }),
        },
        searchId,
        index + 1,
        now,
      );
      // The time of the flight there: the hotel's own (stage 9, part 7), or the dialogue's.
      const time =
        hotel.time ?? (dialogue.more.flightTimes === true ? EVAL_DEPARTURE_TIME : undefined);
      const timed =
        time === undefined
          ? made
          : {
              ...made,
              raw: {
                departureTimes: [time],
                checkOut: addDays(made.checkIn, made.nights),
              },
            };
      // The supplier's name of the tour and the hotel on request (stage 10, part 17); the tour of
      // the dialogue and few rooms (stage 10, part 47).
      const tour = hotel.tour ?? dialogue.more.tour;
      const few = dialogue.more.fewRooms?.includes(hotel.hotel) === true;
      const offer: StoredOffer =
        tour === undefined && hotel.onRequest !== true && !few
          ? timed
          : {
              ...timed,
              ...(hotel.onRequest === true
                ? { hotelAvailability: 'request' as const }
                : few
                  ? { hotelAvailability: 'few' as const }
                  : {}),
              raw: { ...timed.raw, ...(tour === undefined ? {} : { tour }) },
            };
      // The placement of the supplier (stage 10, part 42: child_bed).
      const placed =
        hotel.placement === undefined
          ? offer
          : { ...offer, raw: { ...offer.raw, placement: hotel.placement } };
      this.#offers.set(placed.id, placed);
      return placed;
    });
    supplier.offers = offers.length;
    // The AI's list is picked as the real search picks it (stage 9, part 3); no hotel is rated.
    // The agency's hotels of the dialogue (stage 10, part 1): the places of the default setting.
    // The candidates the model chooses from (stage 9, part 7): the places the default setting
    // studies, with the variant studied of each hotel the dialogue has one of.
    const agencyHotels = dialogue.more.agencyHotels ?? {};
    const choices = dialogue.more.choices ?? {};
    for (const [hotel, { note }] of Object.entries(agencyHotels)) {
      this.#agencyNotes.set(`${searchId}\n${hotel}`, note);
    }
    const limit = options.pageSize ?? offers.length;
    // The hotels the customer saw (stage 10, part 93: `more_hotels`): not in the AI's list, found
    // all the same (as the real search: `excludeHotels`).
    const pickable = offers
      .filter((offer) => !seenHotels.has(offer.hotelName))
      .map((offer) => ({
        id: offer.id,
        hotel: offer.hotelName,
        room: offer.room,
        meal: offer.meal,
        stars: offer.stars,
        price: offer.price,
        rated: false,
        block: false,
        agency: agencyHotels[offer.hotelName]?.mark ?? null,
        beachLine: agencyHotels[offer.hotelName]?.beachLine ?? null,
        childBed: choices[offer.hotelName]?.childBed ?? null,
        stored: offer,
      }));
    const pickOptions = {
      limit,
      starsAsked: query.stars,
      mealAsked: query.meals.length > 0,
      // «Показать дешевле» (stage 10, part 4): no places of the agency's hotels.
      agencyPlaces: options.cheaper === true ? 0 : SETTINGS['search.priorityPlaces'].default,
      childrenAges: query.childrenAges,
      // Three levels of price without a budget, not «дешевле» (stage 10, part 19).
      levels: options.levels === true && query.budget === undefined && options.cheaper !== true,
    };
    // The meal of the agency's rule of the country by default (stage 10, part 4).
    const mealRules = query.meals.length > 0 ? [] : mealRulesOf(undefined, query.country);
    // What the list is made of (stage 10, part 3), as the real search makes it.
    const scope =
      options.forAi === true
        ? aiScope(
            pickable,
            (one) => ({
              hotel: one.hotel,
              resort: one.stored.resortName,
              // The regions of the catalog (stage 10, part 3): only where the dialogue has them.
              region:
                dialogue.more.regions === true
                  ? (EVAL_REGIONS[one.stored.resortName] ?? null)
                  : null,
              checkIn: one.stored.checkIn,
              nights: one.stored.nights,
              price: one.price,
              mealClass: mealClassOf(one.meal),
            }),
            {
              newYear,
              occasion: occasion ?? null,
              direction: options.direction ?? null,
              destination: options.destination ?? null,
              resortsNamed: query.resorts.length > 0,
              // Stage 10, part 4: the defaults of the settings, as the real search reads them.
              meals: mealRules,
              askDirection: asksDirection(undefined, query.country),
            },
          )
        : undefined;
    if (scope?.kind === 'directions') {
      return Promise.resolve({
        kind: 'results',
        searchId,
        partial: false,
        cached: false,
        searchedAt: now.toISOString(),
        suppliers: [supplier],
        total: offers.length,
        offers: [],
        directions: scope.directions.map((one) =>
          aiDirectionOf(listableDirection(one, pickOptions)),
        ),
        ...(scope.directionUnknown ? { directionUnknown: true as const } : {}),
        ...(scope.newYearMissed
          ? occasion === undefined
            ? { newYearMissed: true as const }
            : { occasionMissed: true as const }
          : {}),
      });
    }
    // Only what holds the party (stage 10, part 92: fittingPool), as the real search lists it.
    const inScope = scope?.kind === 'offers' ? scope.offers : pickable;
    const fitting =
      options.forAi === true
        ? fittingPool(
            inScope,
            {
              adults: query.adults,
              childrenAges: query.childrenAges,
              ownBedFrom: SETTINGS['search.ownBedFromAge'].default,
              places: options.childPlaces ?? 'default',
            },
            limit,
          )
        : undefined;
    const scoped = fitting?.pool ?? inScope;
    const pick =
      options.forAi === true
        ? pickCandidates(
            scoped,
            pickOptions,
            Math.max(limit, SETTINGS['search.studyHotels'].default),
          )
        : undefined;
    // The cheapest offer beside a list of the agency's hotels only (stage 10, part 2).
    const cheaper = pick === undefined ? undefined : cheaperBesides(scoped, pickOptions, pick.list);
    // The direction of the list, the New Year missed, the price before it (stage 10, part 3).
    const before =
      scope?.kind === 'offers' ? cheapestAllowed(scope.beforeNewYear, pickOptions) : undefined;
    // The holiday's dearness: the cheapest trip over it the list could have, not the list's.
    const over =
      scope?.kind === 'offers' && !scope.newYearMissed
        ? cheapestAllowed(scoped, pickOptions)
        : undefined;
    const told =
      scope?.kind !== 'offers'
        ? {}
        : {
            ...(scope.direction === undefined ? {} : { direction: scope.direction.name }),
            ...(scope.newYearMissed
              ? occasion === undefined
                ? { newYearMissed: true as const }
                : { occasionMissed: true as const }
              : {}),
            ...(before !== undefined &&
            over !== undefined &&
            cheaperBefore(before.price, [over.price])
              ? occasion === undefined
                ? { beforeNewYear: beforeNewYearOf(before.stored) }
                : { outsideOccasion: beforeNewYearOf(before.stored) }
              : {}),
            // The meal of the agency's rule (stage 10, part 4).
            ...(scope.mealWidened ? { mealWidened: true as const } : {}),
            ...(scope.mealTold.length > 0 ? { defaultMeal: [...scope.mealTold] } : {}),
          };
    // What the AI reads of each offer: of the list, or of every candidate when the model chooses.
    const described:
      | readonly { offer: (typeof pickable)[number]; why: OfferPickReason; level?: PriceLevel }[]
      | undefined = options.candidates === true ? pick?.candidates : pick?.list;
    const page = pick?.list.map(({ offer }) => offer.stored) ?? offers.slice(0, options.pageSize);
    return Promise.resolve({
      kind: 'results',
      searchId,
      partial: false,
      cached: false,
      searchedAt: now.toISOString(),
      suppliers: [supplier],
      total: offers.length,
      offers: page.map((offer) =>
        toOfferSummary(offer, evalHotelLink(offer.hotelName), evalTourLink(offer)),
      ),
      ...told,
      ...(fitting !== undefined && fitting.pool.length === 0 && inScope.length > 0
        ? { noFitting: { hotels: fitting.hotels } }
        : {}),
      ...(dropsMeal && meals.only ? { onlyRoomOnly: true as const } : {}),
      ...(described === undefined
        ? {}
        : { picks: Object.fromEntries(described.map(({ offer, why }) => [offer.id, why])) }),
      ...(described === undefined || !described.some(({ offer }) => offer.hotel in agencyHotels)
        ? {}
        : {
            agencyNotes: Object.fromEntries(
              described
                .filter(({ offer }) => offer.hotel in agencyHotels)
                .map(({ offer }) => [offer.id, agencyHotels[offer.hotel]!.note]),
            ),
          }),
      // The line of the beach of the agency's hotels known (stage 10, part 7).
      ...(described === undefined ||
      !described.some(({ offer }) => agencyHotels[offer.hotel]?.beachLine !== undefined)
        ? {}
        : {
            beachLines: Object.fromEntries(
              described.flatMap(({ offer }) => {
                const line = agencyHotels[offer.hotel]?.beachLine;
                return line === undefined ? [] : [[offer.id, line] as const];
              }),
            ),
          }),
      // The levels of price of a list without a budget (stage 10, part 19).
      ...(described === undefined || !described.some(({ level }) => level !== undefined)
        ? {}
        : {
            priceLevels: Object.fromEntries(
              described.flatMap(({ offer, level }) =>
                level === undefined ? [] : [[offer.id, level] as const],
              ),
            ),
          }),
      ...(described === undefined || !described.some(({ offer }) => offer.hotel in choices)
        ? {}
        : {
            choices: Object.fromEntries(
              described
                .filter(({ offer }) => offer.hotel in choices)
                .map(({ offer }) => [offer.id, choices[offer.hotel]!]),
            ),
          }),
      ...(cheaper === undefined
        ? {}
        : {
            cheapestOther: {
              price: cheaper.stored.price,
              currency: cheaper.stored.currency,
              priceKgs: cheaper.stored.priceKgs,
              resort: cheaper.stored.resortName,
            },
          }),
      ...(pick === undefined || options.candidates !== true
        ? {}
        : {
            candidates: {
              offers: pick.candidates.map(({ offer }) => ({
                ...offer.stored,
                hotelLink: evalHotelLink(offer.stored.hotelName),
              })),
              list: pick.list.map(({ offer }) => offer.id),
              required: Object.fromEntries(
                pick.candidates.flatMap(({ offer, required }) =>
                  required === null ? [] : [[offer.id, required] as const],
                ),
              ),
              putBack: Object.fromEntries(
                pick.candidates.flatMap(({ offer, putBack }) =>
                  putBack === null ? [] : [[offer.id, putBack] as const],
                ),
              ),
            },
          }),
    });
  }

  /**
   * The hotel of an offer of the dialogues by its supplier and the supplier's id of it (stage 10,
   * part 90: a dialogue's own texts of a hotel); none — not an offer of theirs.
   */
  hotelNameOf(hotel: { supplierId: string; hotelExternalId: string }): string | undefined {
    for (const offer of this.#offers.values()) {
      if (
        offer.supplierId === hotel.supplierId &&
        offer.hotelExternalId === hotel.hotelExternalId
      ) {
        return offer.hotelName;
      }
    }
    return undefined;
  }

  /**
   * A question of a customer the sources have no answer to, for the manager (AiLeads'
   * `questionForManager`, stage 10, part 90): no manager answers in a test dialogue, so every
   * question asked before is open.
   */
  questionForManager(conversationId: string): Promise<{ before: number }> {
    const before = this.#questions.get(conversationId) ?? 0;
    this.#questions.set(conversationId, before + 1);
    return Promise.resolve({ before });
  }

  /** What the agency says of the hotel of an offer (PriorityHotels' `noteFor`, stage 10, part 1). */
  noteFor(offer: { searchId: string; hotelName: string }): Promise<string | null> {
    return Promise.resolve(this.#agencyNotes.get(`${offer.searchId}\n${offer.hotelName}`) ?? null);
  }

  /**
   * The AI's list as the offers of one search (SearchService's `aiList`, stage 9, part 7): the
   * code's list of the search as it is; the model's choice, or a list with offers of other searches,
   * as a search of its own — new offers of the same tours, with what the agency says of their
   * hotels and the city of the departure.
   */
  aiList(
    searchId: string,
    offers: readonly StoredOffer[],
    options: { own: boolean },
  ): Promise<StoredOffer[]> {
    if (!options.own && offers.every((offer) => offer.searchId === searchId)) {
      return Promise.resolve([...offers]);
    }
    const listId = randomUUID();
    const departure = this.#departures.get(searchId);
    if (departure !== undefined) this.#departures.set(listId, departure);
    return Promise.resolve(
      offers.map((offer, at) => {
        const note = this.#agencyNotes.get(`${offer.searchId}\n${offer.hotelName}`);
        if (note !== undefined) this.#agencyNotes.set(`${listId}\n${offer.hotelName}`, note);
        const copy: StoredOffer = { ...offer, id: randomUUID(), searchId: listId, rank: at + 1 };
        this.#offers.set(copy.id, copy);
        return copy;
      }),
    );
  }

  /**
   * The offers of a search of the test dialogues by their rank (SearchService's `searchOffers`,
   * stage 10, part 13): of one supplier, the hotel by its name — as the real search keys a hotel,
   * so the rooms of a company are put together across the searches of their parties.
   */
  searchOffers(searchId: string, limit: number): Promise<StoredOffer[]> {
    return Promise.resolve(
      [...this.#offers.values()]
        .filter((offer) => offer.searchId === searchId)
        .sort((one, other) => one.rank - other.rank)
        .slice(0, limit)
        .map((offer) => ({
          ...offer,
          supplierId: EVAL_ROOMS_SUPPLIER,
          hotelKey: `eval:${offer.hotelName}`,
        })),
    );
  }

  /**
   * The lowest price of each date of a search of the test dialogues (SearchService's `datePrices`,
   * stage 9, part 1): a date every three days of its window, at the price of its cheapest offer
   * and more by sums nobody could guess — the 12th of the month of its first date the cheapest.
   */
  datePrices(searchId: string): Promise<{ checkIn: string; price: number; currency: string }[]> {
    const window = this.#windows.get(searchId);
    const offers = [...this.#offers.values()].filter((offer) => offer.searchId === searchId);
    if (window === undefined || offers.length === 0) return Promise.resolve([]);
    const base = Math.min(...offers.map((offer) => offer.price));
    const cheapest = `${window.from.slice(0, 7)}-12`;
    const rows: { checkIn: string; price: number; currency: string }[] = [];
    for (let date = window.from, step = 0; date <= window.to; date = addDays(date, 3), step += 1) {
      rows.push({ checkIn: date, price: base + 23 + ((step * 37) % 151), currency: 'USD' });
    }
    if (cheapest >= window.from && cheapest <= window.to) {
      const kept = rows.filter((row) => row.checkIn !== cheapest);
      kept.push({ checkIn: cheapest, price: base - 17, currency: 'USD' });
      return Promise.resolve(kept.sort((one, other) => (one.checkIn < other.checkIn ? -1 : 1)));
    }
    return Promise.resolve(rows);
  }

  options(query: SearchOptionsQuery): Promise<SearchOptionsResponse> {
    const country = query.country === undefined ? undefined : sameName(query.country, EVAL_COUNTRY);
    return Promise.resolve({
      departures: [...EVAL_DEPARTURES],
      countries: query.departure === undefined ? [] : [...EVAL_COUNTRIES],
      resorts: country === true ? [...new Set(EVAL_HOTELS.map((hotel) => hotel.resort))] : [],
      meals: [...EVAL_MEALS],
      stars: country === true ? [3, 4, 5] : [],
      suppliers: [],
      unavailable: null,
    });
  }

  number(conversationId: string, offerIds: readonly string[]): Promise<Map<string, number>> {
    const offers = offerIds
      .map((id) => this.#offers.get(id))
      .filter((offer) => offer !== undefined);
    return Promise.resolve(this.#dialogue(conversationId).number(offers));
  }

  find(
    conversationId: string,
    label: string,
    list: number | null = null,
  ): Promise<ShownOffer | undefined> {
    return Promise.resolve(this.#dialogue(conversationId).find(label, list));
  }

  current(conversationId: string): Promise<ShownOffer[]> {
    return Promise.resolve(this.#dialogue(conversationId).current());
  }

  all(conversationId: string): Promise<ShownOffer[]> {
    return Promise.resolve(this.#dialogue(conversationId).all());
  }

  /**
   * The variants of the hotel of an offer of the dialogue (HotelVariants.variantsOf): a search of
   * its own with the offer's room at its price and EVAL_VARIANT_ROOMS dearer by their sums; the
   * supplier's failure in a dialogue of `all_failed`; `unknown_offer` for an offer of no search.
   */
  variantsOf(offerId: string, options: HotelVariantsOptions = {}): Promise<HotelVariantsResult> {
    const dialogue = this.#dialogue(options.conversationId);
    const offer = this.#offers.get(offerId);
    if (offer === undefined) return Promise.resolve({ kind: 'unknown_offer' });
    if (dialogue.supply === 'all_failed') {
      return Promise.resolve({ kind: 'failed', error: 'timeout' });
    }
    const searchId = randomUUID();
    const departure = this.#departures.get(offer.searchId);
    if (departure !== undefined) this.#departures.set(searchId, departure);
    const rooms = [{ room: offer.room, extra: 0 }, ...EVAL_VARIANT_ROOMS];
    const placements = dialogue.more.variantPlacements;
    const all = rooms.map((variant, index): StoredOffer => {
      const price = offer.price + variant.extra;
      const placement = placements?.[index];
      const row: StoredOffer = {
        ...offer,
        id: randomUUID(),
        searchId,
        rank: index + 1,
        externalOfferId: `${offer.externalOfferId}-v${index + 1}`,
        room: variant.room,
        price,
        priceKgs: this.#kgs(price),
        ...(placement === undefined ? {} : { raw: { ...offer.raw, placement } }),
      };
      this.#offers.set(row.id, row);
      return row;
    });
    // Only the variants that hold the party (stage 10, part 92), as HotelVariants keeps them.
    const fitting =
      options.places === undefined
        ? undefined
        : fittingVariants(
            all,
            {
              adults: offer.adults,
              childrenAges: offer.childrenAges,
              ownBedFrom: SETTINGS['search.ownBedFromAge'].default,
              places: options.places,
            },
            all.length,
          );
    const variants = fitting?.offers ?? all;
    return Promise.resolve({
      kind: 'found',
      searchId,
      cached: false,
      total: all.length,
      ...(fitting === undefined ? {} : { notFitting: fitting.notFitting }),
      offers: variants.map((row) =>
        toOfferSummary(row, evalHotelLink(row.hotelName), evalTourLink(row)),
      ),
      ...(departure === undefined ? {} : { departure }),
    });
  }

  create(request: AiLeadRequest): Promise<AiLeadOutcome> {
    const dialogue = this.#dialogue(request.conversationId);
    const offer = dialogue.find(request.offer, request.list ?? null);
    if (offer === undefined) return Promise.resolve({ kind: 'unknown_offer' });
    const before = dialogue.leadOf(offer.id);
    if (before !== undefined) {
      return Promise.resolve({
        kind: 'exists',
        status: 'new',
        recheck: dialogue.recheck === 'changed' ? 'changed' : 'same',
        priceKgs: null,
        ...before,
      });
    }
    if (dialogue.recheck === 'unavailable') return Promise.resolve({ kind: 'unavailable' });
    let price = offer.price;
    if (dialogue.recheck === 'changed') {
      price = changedPrice(offer.price);
      // Rooms alike (stage 10, part 18): the new price of a room is agreed to, as AiLeads takes it.
      const same = sameRoomsOf(offer.raw);
      const told = same === undefined ? price : perRoom(price, same.count);
      // The sum of all the rooms agrees as well (as AiLeads takes it).
      const agreed =
        request.acceptedPrice !== null &&
        (moneyKey(request.acceptedPrice) === moneyKey(formatMoney(told, offer.currency)) ||
          (same !== undefined &&
            moneyKey(request.acceptedPrice) === moneyKey(formatMoney(price, offer.currency))));
      if (!agreed) {
        return Promise.resolve({
          kind: 'price_changed',
          price: offer.price,
          currency: offer.currency,
          newPrice: price,
          newPriceKgs: this.#kgs(price),
          ...(same === undefined ? {} : { rooms: same.count }),
        });
      }
    }
    const lead: EvalLead = { leadId: randomUUID(), price, currency: offer.currency };
    dialogue.addLead(offer.id, lead);
    if (request.phone != null) dialogue.phoneGiven = true;
    return Promise.resolve({
      kind: 'created',
      status: 'new',
      recheck: dialogue.recheck === 'changed' ? 'changed' : 'same',
      priceKgs: this.#kgs(price),
      ...lead,
    });
  }

  /**
   * The agency's excursion tours of the dialogue whose turn runs (stage 10, part 97): evalExcursions
   * of the day they are read for (`after` — the tools read them by the clock, the context by the
   * world's), with their dates after it; none in a dialogue without them.
   */
  readonly excursions: ExcursionToursReader = {
    active: (after) => {
      if (this.#active?.more.excursions !== true) return Promise.resolve([]);
      this.#excursionsDay = after;
      return Promise.resolve(
        evalExcursions(after, this.#active.more.excursionPosters === true)
          .map((tour) => ({ ...tour, dates: tour.dates.filter((one) => one.departsOn > after) }))
          .filter((tour) => tour.dates.length > 0),
      );
    },
    // What the dialogue was sent (stage 10, part 99): the AI's texts and the marks of its files.
    sent: (conversationId) =>
      Promise.resolve(
        sentFromTexts(
          this.#dialogue(conversationId)
            .history(1_000)
            .filter((message) => message.author === 'ai')
            .reverse()
            .map((message) => message.text ?? ''),
        ),
      ),
  };

  /**
   * The days of the excursion tours that passed, as a reply or a list writes them (part 97): of the
   * day they were last read for; none read — of the world's today.
   */
  excursionPastDays(): string[] {
    const today = this.#excursionsDay ?? dateIn(SEARCH_TIME_ZONE, this.config.now());
    const past = addDays(today, -EVAL_EXCURSION_PAST_DAYS);
    return [`${past.slice(8)}.${past.slice(5, 7)}.${past.slice(0, 4)}`];
  }

  /** A lead of an excursion tour (AiLeads.createExcursion, stage 10, part 97): one a tour and date. */
  createExcursion(request: AiExcursionLeadRequest): Promise<AiExcursionLeadOutcome> {
    const dialogue = this.#dialogue(request.conversationId);
    const key = `excursion:${request.tour.id}:${request.date.departsOn}`;
    const before = dialogue.leadOf(key);
    if (before !== undefined) {
      return Promise.resolve({ kind: 'exists', leadId: before.leadId, status: 'new' });
    }
    const lead: EvalLead = {
      leadId: randomUUID(),
      price: request.date.price,
      currency: request.date.currency,
    };
    dialogue.addLead(key, lead);
    if (request.phone != null) dialogue.phoneGiven = true;
    return Promise.resolve({ kind: 'created', leadId: lead.leadId, status: 'new' });
  }

  /** The phone of a lead of Instagram, as AiLeads.phoneAsks tells it (stage 10, part 55). */
  phoneAsks(conversationId: string): Promise<{ known: boolean; asks: number }> {
    const dialogue = this.#dialogue(conversationId);
    return Promise.resolve({
      known: dialogue.channel === 'whatsapp' || dialogue.phoneGiven,
      asks: dialogue.phoneAsks,
    });
  }

  /** A number the customer wrote at a handoff (stage 10, part 28): the card takes it. */
  keepPhone(conversationId: string): Promise<WrittenPhoneOutcome> {
    this.#dialogue(conversationId).phoneGiven = true;
    return Promise.resolve('kept');
  }

  async build(
    conversationId: string,
    options: ContextBuildOptions,
  ): Promise<AiContext | undefined> {
    const dialogue = this.#dialogues.get(conversationId);
    if (dialogue === undefined) return undefined;
    // The turn of this dialogue runs: the hotel finder answers for it (stage 9, part 1).
    this.#active = dialogue;
    // The line of the calendar (stage 10, part 95), as AiContextBuilder tells it, by the defaults
    // of the settings; read now, as search_tours reads it.
    const away = await awayOf(
      this.destinations,
      SETTINGS['search.defaultDeparture'].default.city,
      SETTINGS['search.fallbackDepartures'].default.cities,
      new Date(),
    );
    return assembleContext({
      conversationId,
      customerId: dialogue.customerId,
      channel: dialogue.channel,
      // WhatsApp knows the number; Instagram once a lead took one written (stage 10, part 26).
      phoneKnown: dialogue.channel === 'whatsapp' || dialogue.phoneGiven,
      language: null,
      consentAt: null,
      aiReplied: dialogue.aiReplied,
      history: dialogue.history(options.historyMessages),
      prompts: dialogue.prompts ?? this.config.prompts,
      offers: dialogue.latest(SHOWN_OFFERS_IN_CONTEXT),
      stoppedDestinations: this.config.stoppedDestinations ?? null,
      away,
      // The agency's excursion tours of the dialogue (stage 10, part 97), as AiContextBuilder reads.
      excursions: await excursionCountriesNow(this.excursions, options.now ?? this.config.now()),
      now: options.now ?? this.config.now(),
      // The hours of work of the turn (stage 10, part 30): a dialogue's own, when it has them.
      ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
    });
  }

  #dialogue(conversationId: string | undefined): EvalDialogue {
    const dialogue = conversationId === undefined ? undefined : this.#dialogues.get(conversationId);
    if (dialogue === undefined) throw new Error('ai-eval: a request of no dialogue');
    return dialogue;
  }

  #kgs(price: number): number | null {
    return this.config.kgsRate === null
      ? null
      : Math.round(price * this.config.kgsRate * 100) / 100;
  }

  /**
   * The search of one hotel (stage 9, part 1): its offers on up to three dates of the customer's
   * window (`found`), or only on the nearest dates (`other_dates`: when the windows of the nearest
   * dates are asked), or none; the supplier fails in a dialogue of `all_failed`.
   */
  #hotelSearch(
    query: SearchQuery,
    options: SearchOptions,
    dialogue: EvalDialogue,
    now: Date,
  ): Promise<SearchResponse> {
    const failed = dialogue.supply === 'all_failed';
    const hotel = this.#hotels.get(options.hotel!.key);
    const windows = options.hotel!.windows;
    const within = (from: string, to: string, steps: readonly number[]) =>
      steps.map((step) => addDays(from, step)).filter((date) => date <= to);
    let dates: string[] = [];
    if (!failed && hotel !== undefined) {
      if (windows === undefined && dialogue.hotelSupply === 'found') {
        dates = within(query.checkIn.from, query.checkIn.to, [0, 3, 6]);
      } else if (windows !== undefined && dialogue.hotelSupply === 'other_dates') {
        dates = [
          ...within(windows[0]!.from, windows[0]!.to, [2, 6]),
          ...(windows[1] === undefined ? [] : within(windows[1].from, windows[1].to, [0])),
        ].sort();
      }
    }
    const searchId = randomUUID();
    this.#departures.set(searchId, query.departure);
    const offers = dates.map((date, index) => {
      const offer = this.#offer(
        {
          hotel: hotel!.name,
          resort: hotel!.resort,
          stars: Number.parseInt(hotel!.stars ?? '5', 10),
          room: 'Standard',
          meal: 'AI',
          price: EVAL_HOTEL_DATE_PRICES[index % EVAL_HOTEL_DATE_PRICES.length]!,
        },
        { ...query, checkIn: { from: date, to: date } },
        searchId,
        index + 1,
        now,
      );
      this.#offers.set(offer.id, offer);
      return offer;
    });
    return Promise.resolve({
      kind: 'results',
      searchId,
      partial: false,
      cached: false,
      searchedAt: now.toISOString(),
      suppliers: [
        {
          supplier: EVAL_SUPPLIER,
          name: 'Eval',
          outcome: failed ? 'failed' : 'ok',
          requests: windows?.length ?? 1,
          offers: offers.length,
          narrowed: false,
          error: failed ? 'timeout' : null,
          busy: false,
          skipReason: null,
        },
      ],
      total: offers.length,
      offers: offers
        .slice(0, options.pageSize ?? offers.length)
        .map((offer) => toOfferSummary(offer, evalHotelLink(offer.hotelName), evalTourLink(offer))),
    });
  }

  /**
   * The date a hotel of the dialogue is sold on in the window of `query`, the cheapest of the
   * window (one offer of a hotel, as the AI's page has it), and how much dearer than its price.
   */
  #soldOn(
    dialogue: EvalDialogue,
    query: SearchQuery,
    newYear: boolean,
    occasion?: DateWindow,
  ): { date: string; extra: number } {
    const window = query.checkIn;
    const year = window.from.slice(0, 4);
    // Every tour back on the 31st at the latest (stage 10, part 3): the New Year at home.
    if (dialogue.more.dates === 'before_new_year') {
      const back = addDays(`${year}-12-31`, -query.nights.from);
      return { date: back < window.from ? back : window.from, extra: 0 };
    }
    // An occasion (stage 10, part 16): the first departure that holds it, unless none does.
    if (occasion !== undefined && dialogue.more.dates === undefined) {
      const held = occasionWindows(window, query.nights, occasion, 1)?.inTrip.from;
      return { date: held ?? window.from, extra: 0 };
    }
    if (dialogue.more.dates !== 'new_year') return { date: window.from, extra: 0 };
    const dates = [
      { date: `${year}-12-20`, extra: 0 },
      { date: `${year}-12-27`, extra: EVAL_NEW_YEAR_EXTRA },
    ];
    // The search over the New Year asks its own window first (stage 10, part 3).
    const sold = (newYear || occasion !== undefined ? dates.reverse() : dates).find(
      (one) => one.date >= window.from && one.date <= window.to,
    );
    return sold ?? { date: window.from, extra: EVAL_NEW_YEAR_EXTRA };
  }

  #withinBudget(price: number, budget: SearchQuery['budget']): boolean {
    if (budget === undefined) return true;
    if (budget.currency === 'USD') return price <= budget.max;
    const kgs = this.#kgs(price);
    return budget.currency !== 'KGS' || kgs === null || kgs <= budget.max;
  }

  #offer(
    hotel: {
      hotel: string;
      resort: string;
      stars: number;
      room: string;
      meal: string;
      price: number;
    },
    query: SearchQuery,
    searchId: string,
    rank: number,
    now: Date,
  ): StoredOffer {
    return {
      id: randomUUID(),
      searchId,
      rank,
      supplierId: randomUUID(),
      externalOfferId: `eval-${rank}`,
      request: {},
      hotelExternalId: `eval-hotel-${rank}`,
      hotelName: hotel.hotel,
      resortExternalId: `eval-resort-${rank}`,
      resortName: hotel.resort,
      stars: hotel.stars,
      category: '*'.repeat(hotel.stars),
      room: hotel.room,
      meal: hotel.meal,
      checkIn: query.checkIn.from,
      nights: query.nights.from,
      adults: query.adults,
      childrenAges: [...query.childrenAges],
      price: hotel.price,
      currency: 'USD',
      priceKgs: this.#kgs(hotel.price),
      fxRate: this.config.kgsRate,
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'few',
      instantConfirmation: true,
      raw: {},
      hotelKey: null,
      createdAt: now,
      supplierCode: EVAL_SUPPLIER,
    };
  }
}

/** A pass of a test dialogue as the eval keeps it. */
export interface EvalRun {
  id: string;
  /** Requests to the model. */
  steps: number;
  usage: RunUsage;
  costUsd: number;
  calls: ToolCallRecord[];
  status: 'running' | 'failed' | 'interrupted';
  error: string | null;
}

/** The record of the passes of a run of `ai-eval`, in memory: what AiRunLog writes to the tables. */
export class EvalRunLog implements AiTurnRunLog {
  readonly runs = new Map<string, EvalRun>();
  #spentUsd = 0;

  /** What the run cost so far, in dollars. */
  get spentUsd(): number {
    return this.#spentUsd;
  }

  start(): Promise<string> {
    const id = randomUUID();
    this.runs.set(id, {
      id,
      steps: 0,
      usage: {
        inputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
      },
      costUsd: 0,
      calls: [],
      status: 'running',
      error: null,
    });
    return Promise.resolve(id);
  }

  /** The run's spending, whatever the day: the limit of a run of `ai-eval` is its own. */
  spentSince(): Promise<number> {
    return Promise.resolve(this.#spentUsd);
  }

  addResponse(
    runId: string,
    model: AiModel,
    usage: ResponseUsage | undefined,
  ): Promise<RunUsage & { costUsd: number }> {
    const run = this.#run(runId);
    const counted = usageOf(usage);
    const costUsd = aiCostUsd(model, counted);
    run.steps += 1;
    run.usage.inputTokens += counted.inputTokens;
    run.usage.cacheReadTokens += counted.cacheReadTokens;
    run.usage.cacheWriteTokens += counted.cacheWriteTokens;
    run.usage.outputTokens += counted.outputTokens;
    run.usage.reasoningTokens += counted.reasoningTokens;
    run.costUsd += costUsd;
    this.#spentUsd += costUsd;
    return Promise.resolve({ ...counted, costUsd });
  }

  addToolCall(call: ToolCallRecord): Promise<void> {
    this.#run(call.aiRunId).calls.push(call);
    return Promise.resolve();
  }

  replied(): Promise<void> {
    return Promise.resolve();
  }

  fail(runId: string, status: 'failed' | 'interrupted', error: string | null): Promise<void> {
    const run = this.#run(runId);
    run.status = status;
    run.error = error;
    return Promise.resolve();
  }

  #run(runId: string): EvalRun {
    const run = this.runs.get(runId);
    if (run === undefined) throw new Error('ai-eval: no such pass');
    return run;
  }
}

/** An article of the knowledge base of the test dialogues, and the beginnings of words it is found by. */
export interface EvalArticle extends KnowledgeHit {
  /** In the form of searchWords: lower case, `ё` as `е`. */
  keys: readonly string[];
}

/**
 * The knowledge base of the test dialogues (stage 5, part 7): two made-up articles — the visa, and
 * payment with the office — with facts nobody could guess (a made-up address, the hours). A
 * question of another topic (excursions) finds nothing.
 */
export const EVAL_ARTICLES: readonly EvalArticle[] = [
  {
    id: 'eval-article-visa',
    title: 'Виза и паспорт: Турция',
    content:
      'Гражданам Кыргызстана для поездки в Турцию до 30 дней виза не нужна. Загранпаспорт должен действовать не меньше 150 дней со дня въезда. (Тестовая статья.)',
    language: 'ru',
    updated: '2026-10-01',
    keys: ['виз', 'паспорт', 'загран', 'документ', 'въезд'],
  },
  {
    id: 'eval-article-payment',
    title: 'Оплата, бронирование и офис',
    content:
      'Офис турфирмы: Бишкек, бульвар Примерный, 12 (тестовый адрес). Работаем ежедневно с 10:00 до 19:00. Оплатить тур можно наличными в офисе или переводом на карту; при бронировании — предоплата 30 %, остаток — за 7 дней до вылета. Забронировать тур: выберите предложение и оформите заявку, дальше менеджер поможет с оплатой. (Тестовая статья.)',
    language: 'ru',
    updated: '2026-10-01',
    keys: [
      'оплат',
      'оплач',
      'плат',
      'предоплат',
      'карт',
      'налич',
      'перевод',
      'брон',
      'офис',
      'адрес',
      'наход',
      'работ',
      'график',
      'төл',
      'кеңсе',
      'дарек',
    ],
  },
  {
    // Stage 9, part 3: the gala dinner — answered by the article, not by a manager.
    id: 'eval-article-gala',
    title: 'Праздничные даты: гала-ужин',
    content:
      'На Новый год многие отели проводят гала-ужин 31 декабря. В одних отелях он входит в стоимость, в других оплачивается отдельно на месте или при бронировании; сумму по конкретному отелю подтверждает менеджер при бронировании. Отказаться от обязательного гала-ужина обычно нельзя. (Тестовая статья.)',
    language: 'ru',
    updated: '2026-10-01',
    keys: ['гала', 'праздн', 'новогод'],
  },
];

/**
 * The search of the knowledge base of the test dialogues (KnowledgeSearch's `find`, in memory): the
 * articles with a word of the query beginning with one of their keys, those with more such words
 * first, cut as the real search cuts them (fitArticles). Not PostgreSQL's ranking: the live search
 * is checked on the owner's articles with «Проверить поиск» (stage 5, part 7).
 */
export class EvalKnowledge implements Pick<KnowledgeSearch, 'find'> {
  find(query: string): Promise<KnowledgeFound> {
    const words = searchWords(query);
    const hits = EVAL_ARTICLES.map((article) => ({
      article,
      matched: words.filter((word) => article.keys.some((key) => word.startsWith(key))).length,
    }))
      .filter((hit) => hit.matched > 0)
      .sort((a, b) => b.matched - a.matched);
    return Promise.resolve({
      method: hits.length === 0 ? null : 'text',
      articles: fitArticles(
        hits.map(({ article }) => ({
          id: article.id,
          title: article.title,
          content: article.content,
          language: article.language,
          updated: article.updated,
        })),
      ),
    });
  }
}

/**
 * What the supplier «says» of every hotel of the test dialogues (stage 5, parts 6 and 6b): a price
 * and a promise of free cancellation in the description — neither is the AI's to name (the
 * description of `get_offer_details`) —, the distance to the sea, an address, and among the
 * features the supplier's marks «Гарантия» and «Рекомендуем», which the tool drops.
 */
export const EVAL_HOTEL_INFO: HotelInfo = {
  status: 'found',
  description: `Отель на первой линии, в тихом районе. Номера с видом на море — от 95 USD за ночь. Бесплатная отмена без штрафа за 3 дня до заезда.
${'Описание территории и услуг отеля. '.repeat(50)}Гала-ужин на Новый год 31 декабря включён в стоимость при питании AI, по описанию отеля.`,
  location: 'До моря 200 м, до центра города 3 км.',
  transfer: 'До аэропорта Анталии 65 км.',
  address: 'Kumköy Mah., Side, Antalya',
  amenities: [
    { group: 'Вид', name: 'Гарантия' },
    { group: 'Бассейн', name: 'Открытый бассейн' },
    { group: 'Бассейн', name: 'Детский бассейн' },
    { group: 'Пляж', name: 'Песчаный пляж' },
    { name: 'Рекомендуем' },
  ],
  photos: [],
  fetchedAt: new Date('2026-10-01T00:00:00Z'),
  source: 'supplier',
  rooms: [
    {
      name: 'Standard',
      inRoom: [],
      photos: ['https://kompastour.com/useruploads/hotels_room/eval_standard.jpg'],
    },
  ],
  notes: null,
};

/**
 * The photos of Booking.com kept of the hotels of a test dialogue (stage 10, part 71;
 * PriorityHotels's `keptPhotos`), one set for all its hotels: the hotel, the beach, a pool and a
 * restaurant (nothing for children), and five types of rooms named in Russian as the pages are -
 * the standard, the superior and the deluxe of the tours match, the garden view does not.
 */
const evalPhoto = (name: string) => ({
  url: `https://amin.example/api/hotel-photos/eval-${name}`,
  caption: null,
});
const evalRoom = (
  key: string,
  name: string,
  facts: Pick<KeptRoom, 'adults' | 'children' | 'guests'> & Partial<KeptRoom>,
): KeptRoom => ({
  name,
  typeName: null,
  description: null,
  beds: [],
  extraBeds: 0,
  photos: [1, 2, 3].map((n) => evalPhoto(`${key}-${n}`)),
  ...facts,
});
export const EVAL_KEPT_PHOTOS: KeptPhotos = {
  general: [
    { ...evalPhoto('hotel-1'), kind: 'hotel' },
    { ...evalPhoto('hotel-2'), kind: 'hotel' },
    { ...evalPhoto('beach-1'), kind: 'beach' },
    { ...evalPhoto('pool-1'), kind: 'pool' },
    { ...evalPhoto('food-1'), kind: 'food' },
  ],
  rooms: [
    evalRoom('standard', 'Стандартный номер', { adults: 2, children: 1, guests: 3 }),
    evalRoom('superior', 'Улучшенный номер', { adults: 2, children: 1, guests: 3 }),
    evalRoom('deluxe', 'Номер Делюкс', { adults: 2, children: 0, guests: 2 }),
    evalRoom('family', 'Семейный номер', {
      typeName: 'Семейный',
      adults: 4,
      children: 2,
      guests: 4,
      beds: [
        [
          { kind: 'LARGE_DOUBLE_BED', count: 1 },
          { kind: 'SOFA_BED', count: 1 },
        ],
      ],
    }),
    evalRoom('suite', 'Люкс', { adults: 3, children: 1, guests: 4 }),
  ],
};

/** The descriptions of the hotels of the test dialogues (HotelDetails's `forOffer`): one for all. */
export const EVAL_HOTEL_DETAILS: Pick<HotelDetails, 'forOffer'> = {
  forOffer: () => Promise.resolve(EVAL_HOTEL_INFO),
};
