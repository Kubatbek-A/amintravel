import {
  FAVOURITE_SEARCH_NAME_MAX,
  type FavouriteSearchParams,
  FavouriteSearchParamsSchema,
  type FavouriteSearchView,
  type FavouriteTourView,
  type SearchPanelRequestInput,
} from '@amin/contracts';
import { initialSearchForm, type SearchFormValues } from '../search/search-form-values.js';
import { nightsText } from '../search/search-words.js';

/*
 * The words and the forms of «Избранное» (stage 10, part 63 — the task 8). Pure functions.
 */

/** `2027-01-08` → `08.01`. */
const dayMonth = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

/** «8–17.12», «28.12–05.01», one day — «08.12». */
export function datesShort(from: string, to: string): string {
  if (from === to) return dayMonth(from);
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return `${Number(from.slice(8, 10))}–${dayMonth(to)}`;
  }
  return `${dayMonth(from)}–${dayMonth(to)}`;
}

/** «2 взр.», «2 взр. + 1 реб.». */
export function partyShort(adults: number, childrenAges: readonly number[]): string {
  return childrenAges.length === 0
    ? `${adults} взр.`
    : `${adults} взр. + ${childrenAges.length} реб.`;
}

/** The parameters a saved search keeps, of the body of a search: without what belongs to one run. */
export function paramsOf(body: SearchPanelRequestInput): FavouriteSearchParams {
  // The schema drops `progressId` and `more`, and gives the lists left out.
  return FavouriteSearchParamsSchema.parse(body);
}

/**
 * The name a saved search gets by itself (the task, point 2: «Фукуок из Алматы, 8-17.12, 2 взр.»):
 * the resorts or the country, the city of the departure, the days, the party. «вылет Алматы» — the
 * name of a city is not declined.
 */
export function defaultSearchName(params: FavouriteSearchParams): string {
  const place = params.resorts.length > 0 ? params.resorts.join(', ') : params.country;
  return [
    place,
    `вылет ${params.departure}`,
    datesShort(params.checkIn.from, params.checkIn.to),
    partyShort(params.adults, params.childrenAges),
  ]
    .join(', ')
    .slice(0, FAVOURITE_SEARCH_NAME_MAX);
}

/** The parameters of a saved search in one line: what the list shows under its name. */
export function paramsLine(params: FavouriteSearchParams): string {
  const nights =
    params.nights.from === params.nights.to
      ? nightsText(params.nights.from)
      : `${params.nights.from}–${nightsText(params.nights.to)}`;
  return [
    `${params.country}${params.resorts.length > 0 ? `: ${params.resorts.join(', ')}` : ''}`,
    `из ${params.departure}`,
    datesShort(params.checkIn.from, params.checkIn.to),
    nights,
    partyShort(params.adults, params.childrenAges),
    params.stars.length > 0 ? `${[...params.stars].sort().join(', ')}★` : null,
    params.hotels !== undefined && params.hotels.length > 0
      ? params.hotels.map((hotel) => hotel.name).join(', ')
      : null,
    params.budget === undefined ? null : `до ${params.budget.max} ${params.budget.currency}`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/** The days of departure of a saved search have begun: it is not run, new ones are chosen. */
export function searchPassed(
  params: Pick<FavouriteSearchParams, 'checkIn'>,
  today: string,
): boolean {
  return params.checkIn.from < today;
}

/** The departure of a saved tour is before today. */
export function tourPassed(tour: Pick<FavouriteTourView, 'offer'>, today: string): boolean {
  return tour.offer.checkIn < today;
}

/**
 * The form of a saved search (the task, point 3): the fields as it was saved; the suppliers not
 * named — unticked, of those the form knows.
 */
export function formValuesOf(
  params: FavouriteSearchParams,
  suppliers: readonly string[],
): SearchFormValues {
  return {
    ...initialSearchForm(),
    departure: params.departure,
    country: params.country,
    resorts: [...params.resorts],
    checkInFrom: params.checkIn.from,
    checkInTo: params.checkIn.to,
    nightsFrom: String(params.nights.from),
    nightsTo: String(params.nights.to),
    adults: String(params.adults),
    childrenAges: params.childrenAges.map(String),
    meals: [...params.meals],
    stars: params.stars.map(String),
    budget: params.budget === undefined ? '' : String(params.budget.max),
    ...(params.budget === undefined ? {} : { budgetCurrency: params.budget.currency }),
    mealFrom: params.mealFrom ?? null,
    hotels: params.hotels === undefined ? [] : [...params.hotels],
    skippedSuppliers:
      params.suppliers === undefined
        ? []
        : suppliers.filter((code) => !params.suppliers!.includes(code)),
  };
}

/** A day `days` after an ISO date. */
function dayAfter(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * «Искать похожие» of a saved tour that is no more (the task, point 5): the request of its search
 * narrowed to the tour — its resort, three days each way of its departure (from today at the
 * earliest), its nights, its party, its stars; the departure passed — the week from tomorrow.
 */
export function similarForm(tour: FavouriteTourView, today: string): SearchFormValues {
  const offer = tour.offer;
  const fresh = initialSearchForm();
  const tomorrow = dayAfter(today, 1);
  const from = dayAfter(offer.checkIn, -3) < tomorrow ? tomorrow : dayAfter(offer.checkIn, -3);
  const to = dayAfter(offer.checkIn, 3) < from ? dayAfter(from, 6) : dayAfter(offer.checkIn, 3);
  return {
    ...fresh,
    departure: tour.query?.departure ?? null,
    country: tour.query?.country ?? null,
    resorts: [offer.resort],
    checkInFrom: from,
    checkInTo: to,
    nightsFrom: String(offer.nights),
    nightsTo: String(offer.nights),
    adults: String(offer.adults),
    childrenAges: offer.childrenAges.map(String),
    stars: offer.stars === null ? [] : [String(offer.stars)],
  };
}

/**
 * The saved tours as the list shows them (the task, point 6): those of a customer when one is
 * chosen, those whose hotel, search or customer has the words; the newest first, the passed at the
 * bottom.
 */
export function shownTours(
  tours: readonly FavouriteTourView[],
  today: string,
  words: string,
  customerId: string | null,
  nameOf: (tour: FavouriteTourView) => string,
): FavouriteTourView[] {
  const wanted = words.trim().toLowerCase();
  return tours
    .filter((tour) => customerId === null || tour.customer?.id === customerId)
    .filter(
      (tour) =>
        wanted === '' ||
        [tour.offer.hotel, tour.offer.resort, tour.note, nameOf(tour)].some((text) =>
          text.toLowerCase().includes(wanted),
        ),
    )
    .sort((one, other) => {
      const passed = Number(tourPassed(one, today)) - Number(tourPassed(other, today));
      return passed !== 0 ? passed : other.savedAt.localeCompare(one.savedAt);
    });
}

/** The saved searches as the list shows them: by the words of the name or customer, the newest first. */
export function shownSearches(
  searches: readonly FavouriteSearchView[],
  words: string,
  customerId: string | null,
  nameOf: (search: FavouriteSearchView) => string,
): FavouriteSearchView[] {
  const wanted = words.trim().toLowerCase();
  return searches
    .filter((search) => customerId === null || search.customer?.id === customerId)
    .filter(
      (search) =>
        wanted === '' ||
        [search.name, search.note, nameOf(search)].some((text) =>
          text.toLowerCase().includes(wanted),
        ),
    )
    .sort((one, other) => other.savedAt.localeCompare(one.savedAt));
}
