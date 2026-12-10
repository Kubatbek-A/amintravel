import type { OfferHotelLinks, OfferHotelResponse, SearchPanelRequestInput } from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  getBudgetCurrencies,
  getClientText,
  getDepartureDates,
  getDeparturePrices,
  getOfferContents,
  getOfferDetails,
  getOfferHotel,
  getPanelCharges,
  getPanelHotelList,
  getPanelHotelOptions,
  getSearchOptions,
  getSearchPanel,
  getSearchProgress,
  getSearchRows,
  getSupplierLink,
  recheckOffer,
  searchHotelMore,
  searchTours,
  setBookingLink,
} from '../api/search.js';
import { useOfferRef, useOfferSource } from './offer-source.js';
import type { DepartureAsk } from './search-form-values.js';

/** The server keeps the lists a minute; the panel does not ask again sooner. */
const OPTIONS_STALE_MS = 60_000;
/** The list of hotels of a direction is kept ten minutes within the page (the server — five). */
const HOTEL_LIST_STALE_MS = 10 * 60_000;
/** The days with departures are kept half an hour within the page (the server — an hour). */
const DEPARTURE_DATES_STALE_MS = 30 * 60_000;
/** A new party asks the days of departure once its counts have stood this long (stage 10, part 75). */
const DEPARTURE_PARTY_WAIT_MS = 400;
/**
 * The prices of the days are kept half an hour within the page, as the server keeps them by default
 * (stage 10, part 80: `search.departurePricesMinutes`, not read from the server): the page does not
 * ask again before the server would ask the suppliers. The days of a search done add to them at
 * once all the same (part 79).
 */
export const DEPARTURE_PRICES_STALE_MS = 30 * 60_000;

/** The lists of the form for the city and the country chosen so far (null: not chosen). */
export function useSearchOptions(departure: string | null, country: string | null) {
  return useQuery({
    queryKey: ['search', 'options', departure, country],
    queryFn: ({ signal }) =>
      getSearchOptions(
        {
          ...(departure === null ? {} : { departure }),
          ...(departure === null || country === null ? {} : { country }),
        },
        signal,
      ),
    staleTime: OPTIONS_STALE_MS,
    // The lists of the previous choice stay on screen while the next ones load.
    placeholderData: keepPreviousData,
  });
}

/** A search. Its result is kept by the page; nothing is cached by the panel. */
export function useSearchTours() {
  return useMutation({ mutationFn: (body: SearchPanelRequestInput) => searchTours(body) });
}

/** How often the page asks who has answered a search that runs (stage 10, part 45). */
export const PROGRESS_POLL_MS = 1_000;

/** Who has answered the search `progressId` so far, asked a second at a time while it runs. */
export function useSearchProgress(progressId: string | undefined, running: boolean) {
  return useQuery({
    queryKey: ['search', 'progress', progressId],
    queryFn: ({ signal }) => getSearchProgress(progressId!, signal),
    enabled: progressId !== undefined && running,
    refetchInterval: running ? PROGRESS_POLL_MS : false,
    retry: false,
  });
}

/**
 * Every offer of a search with its hotel (stage 10, part 45); a search never changes. `enabled` —
 * the page reads the days of a search done for the calendar (stage 10, part 79): the same query as
 * the list's, one request.
 */
export function useSearchPanel(searchId: string, enabled = true) {
  return useQuery({
    queryKey: ['search', 'panel', searchId],
    queryFn: ({ signal }) => getSearchPanel(searchId, signal),
    staleTime: Infinity,
    enabled,
  });
}

/**
 * What each supplier's answers to the search held (stage 10, part 83): asked only for an
 * administrator (`enabled`), once; a failure shows nothing.
 */
export function useSearchRows(searchId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['search', 'rows', searchId],
    queryFn: ({ signal }) => getSearchRows(searchId, signal),
    staleTime: Infinity,
    retry: false,
    enabled,
  });
}

/** The required extras of offers of a search, asked of their suppliers (stage 10, part 41). */
export function usePanelCharges() {
  return useMutation({
    mutationFn: (ask: { searchId: string; offerIds: readonly string[] }) =>
      getPanelCharges(ask.searchId, ask.offerIds),
  });
}

/** «Найти больше туров» of one hotel: a search of every variant of it (stage 10, part 45). */
export function useHotelMore(searchId: string) {
  return useMutation({
    mutationFn: (ask: {
      hotelKey: string;
      form: Pick<SearchPanelRequestInput, 'mealFrom' | 'suppliers'> & { fresh?: boolean };
    }) => searchHotelMore(searchId, ask.hotelKey, ask.form),
  });
}

/**
 * Every hotel of the direction for the list of the form (stage 10, part 50), of the resorts chosen
 * when there are: kept while the form is worked with — the catalog changes once a day.
 */
export function usePanelHotelList(
  departure: string | null,
  country: string | null,
  resorts: readonly string[],
) {
  const chosen = [...resorts].sort();
  return useQuery({
    queryKey: ['search', 'hotel-list', departure, country, chosen],
    queryFn: ({ signal }) =>
      getPanelHotelList(
        {
          departure: departure!,
          country: country!,
          ...(chosen.length === 0 ? {} : { resorts: chosen }),
        },
        signal,
      ),
    enabled: departure !== null && country !== null,
    staleTime: HOTEL_LIST_STALE_MS,
    gcTime: HOTEL_LIST_STALE_MS,
    retry: false,
  });
}

/**
 * The days with departures of the city and the country chosen (stage 10, part 74), for the
 * calendar of the dates: asked as soon as both are chosen — before the calendar is opened — and
 * kept while the form is worked with. With the seats of each for the party of the form (part 75):
 * another party is asked once its counts stand DEPARTURE_PARTY_WAIT_MS — not at each step of a
 * count — and the days of the party before stay meanwhile (another city or country: not).
 */
export function useDepartureDates(
  departure: string | null,
  country: string | null,
  party: { adults: number; children: number },
) {
  // A text, not the object: a new object at each render would never settle.
  const [settled] = useDebouncedValue(`${party.adults}:${party.children}`, DEPARTURE_PARTY_WAIT_MS);
  const [adults = party.adults, children = party.children] = settled.split(':').map(Number);
  return useQuery({
    queryKey: ['search', 'departure-dates', departure, country, adults, children],
    queryFn: ({ signal }) =>
      getDepartureDates({ departure: departure!, country: country!, adults, children }, signal),
    enabled: departure !== null && country !== null,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === departure && previousQuery.queryKey[3] === country
        ? previous
        : undefined,
    staleTime: DEPARTURE_DATES_STALE_MS,
    gcTime: DEPARTURE_DATES_STALE_MS,
    retry: false,
    // Not again by itself (focus, reconnect): each is a heavy request to the suppliers.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** The conditions of the prices as one text: the key of their requests, settled before sent. */
const askKey = (ask: DepartureAsk): string =>
  [ask.adults, ask.ages.join('.'), ask.nightsFrom, ask.nightsTo].join('|');

/** The conditions of a key (askKey). */
function askOfKey(key: string): DepartureAsk {
  const [adults = '', ages = '', from = '', to = ''] = key.split('|');
  return {
    adults: Number(adults),
    ages: ages === '' ? [] : ages.split('.').map(Number),
    nightsFrom: Number(from),
    nightsTo: Number(to),
  };
}

/**
 * The prices of the days of `months` of the city and the country chosen, for the conditions of the
 * form (stage 10, part 77): a request a month; new conditions are asked once they have stood
 * DEPARTURE_PARTY_WAIT_MS; until their prices come the days are not got yet (those of the conditions
 * before would show the price of other nights or party).
 */
export function useDeparturePrices(
  departure: string | null,
  country: string | null,
  ask: DepartureAsk,
  months: readonly string[],
) {
  // A text, not the object: a new object at each render would never settle.
  const [settled] = useDebouncedValue(askKey(ask), DEPARTURE_PARTY_WAIT_MS);
  const asked = askOfKey(settled);
  return useQueries({
    queries: months.map((month) => ({
      queryKey: ['search', 'departure-prices', departure, country, settled, month],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getDeparturePrices({ departure: departure!, country: country!, month, ...asked }, signal),
      enabled: departure !== null && country !== null,
      staleTime: DEPARTURE_PRICES_STALE_MS,
      gcTime: DEPARTURE_PRICES_STALE_MS,
      retry: false,
      // Not again by itself (focus, reconnect): each is a heavy request to the suppliers.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    })),
  });
}

/**
 * The hotels of the country by three letters of the name at least: the names alike the list of the
 * form offers when none of its own has the words (stage 10, part 50); `enabled` — when they are.
 */
export function usePanelHotelOptions(country: string | null, words: string, enabled = true) {
  const trimmed = words.trim();
  return useQuery({
    queryKey: ['search', 'hotel-options', country, trimmed.toLowerCase()],
    queryFn: ({ signal }) => getPanelHotelOptions(country!, trimmed, signal),
    enabled: enabled && country !== null && trimmed.length >= 3,
    staleTime: OPTIONS_STALE_MS,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** The recheck of one offer's price. */
export function useRecheckOffer() {
  const source = useOfferSource();
  return useMutation({
    mutationFn: (offerId: string) => recheckOffer(source.id ?? offerId, source.base),
    onSuccess: (result) => source.onRecheck?.(result),
  });
}

/** The card of a tour, read when it is shown; an offer never changes, so it is not read again. */
export function useOfferDetails(offerId: string) {
  return useQuery({
    queryKey: ['search', 'offer', offerId],
    queryFn: ({ signal }) => getOfferDetails(offerId, signal),
    staleTime: Infinity,
  });
}

/**
 * The description of the hotel of an offer (stage 5, part 6), read when the card is shown: kept
 * for an hour within the page (the server keeps it a week); not asked again on a failure by itself.
 */
export function useOfferHotel(offerId: string) {
  const ref = useOfferRef(offerId);
  return useQuery({
    queryKey: ['search', 'offer-hotel', ref.base, ref.id],
    queryFn: ({ signal }) => getOfferHotel(ref.id, signal, ref.base),
    staleTime: 60 * 60 * 1_000,
    retry: false,
  });
}

/**
 * What an offer is made of (stage 9, part 5), read when the card is shown: kept ten minutes within
 * the page, as the server keeps it; not asked again on a failure by itself.
 */
export function useOfferContents(offerId: string) {
  const ref = useOfferRef(offerId);
  return useQuery({
    queryKey: ['search', 'offer-contents', ref.base, ref.id],
    queryFn: ({ signal }) => getOfferContents(ref.id, signal, ref.base),
    staleTime: 10 * 60 * 1_000,
    retry: false,
  });
}

/**
 * A manager's link of the hotel at Booking.com (stage 6, part 5c): the links in the description of
 * the hotel on screen change at once.
 */
export function useSetBookingLink(offerId: string) {
  const client = useQueryClient();
  const ref = useOfferRef(offerId);
  return useMutation({
    mutationFn: (url: string | null) => setBookingLink(ref.id, { url }, ref.base),
    onSuccess: (links: OfferHotelLinks) => {
      client.setQueryData<OfferHotelResponse>(
        ['search', 'offer-hotel', ref.base, ref.id],
        (hotel) => (hotel === undefined ? hotel : { ...hotel, links }),
      );
    },
  });
}

/**
 * The currencies the budget of the form applies in (stage 4, part 7): read with the form, again
 * after a minute at most — an administrator may set a rate meanwhile.
 */
export function useBudgetCurrencies() {
  return useQuery({
    queryKey: ['search', 'budget-currencies'],
    queryFn: ({ signal }) => getBudgetCurrencies(signal),
    staleTime: OPTIONS_STALE_MS,
    retry: false,
  });
}

/**
 * The text of variants for the customer, asked at each copy: the price may have changed;
 * `hotelsOnly` — the blocks of their hotels alone (stage 10, part 73).
 */
export function useClientText(hotelsOnly = false) {
  const source = useOfferSource();
  return useMutation({
    mutationFn: (offerIds: readonly string[]) =>
      getClientText(source.id === null ? offerIds : [source.id], source.base, hotelsOnly),
  });
}

/** The page of the supplier's search of an offer: an offer never changes, nor its address. */
export function useSupplierLink(offerId: string) {
  const ref = useOfferRef(offerId);
  return useQuery({
    queryKey: ['search', 'supplier-link', ref.base, ref.id],
    queryFn: ({ signal }) => getSupplierLink(ref.id, signal, ref.base),
    staleTime: Infinity,
    retry: false,
  });
}
