import type {
  FavouriteSearchView,
  FavouriteTourView,
  OfferDetails,
  RecheckResponse,
  SearchOptionsResponse,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bishkekDate } from '../search/search-form-values.js';
import { calls, signedIn } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';
import {
  datesShort,
  defaultSearchName,
  formValuesOf,
  searchPassed,
  shownTours,
  similarForm,
} from './favourite-words.js';

const TOUR_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11';
const OTHER_TOUR = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f12';
const OFFER_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21';

const OFFER: OfferDetails = {
  id: OFFER_ID,
  supplier: 'kompas',
  hotel: 'Cuu Long Hotel Phu Quoc',
  resort: 'Фукуок',
  stars: 4,
  category: '4*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: bishkekDate(30),
  nights: 9,
  adults: 2,
  childrenAges: [],
  price: 1500,
  currency: 'USD',
  priceKgs: 130_500,
  kgsRate: 87,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'few',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
  supplierName: 'Kompas',
  foundAt: '2026-12-05T05:00:00.000Z',
  checkOut: bishkekDate(39),
  hotelNights: null,
  tour: null,
  programType: null,
  placement: null,
  specialOffer: null,
  specialOfferUntil: null,
  earlyBooking: false,
  flight: null,
  hotelAttributes: [],
  roomNote: null,
  mealNote: null,
  specialOfferNote: null,
  note: null,
  cancelBefore: null,
  cancelPenalty: null,
  cancelPenaltyCurrency: null,
  receivingParty: null,
  hotelUrl: null,
  tourUrl: null,
  bookable: null,
} as unknown as OfferDetails;

const QUERY = {
  departure: 'Алматы',
  country: 'Вьетнам',
  resorts: ['Фукуок'],
  checkIn: { from: bishkekDate(10), to: bishkekDate(17) },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

const tour = (overrides: Partial<FavouriteTourView> = {}): FavouriteTourView => ({
  id: TOUR_ID,
  savedAt: '2026-12-05T05:00:00.000Z',
  note: '',
  customer: null,
  live: false,
  offer: OFFER,
  query: QUERY,
  photo: null,
  beachLine: null,
  flightKind: 'charter',
  charges: null,
  ...overrides,
});

const savedSearch = (overrides: Partial<FavouriteSearchView> = {}): FavouriteSearchView => ({
  id: SEARCH_ID,
  name: 'Фукуок, вылет Алматы',
  note: '',
  params: { ...QUERY, suppliers: ['kompas'] },
  customer: null,
  savedAt: '2026-12-05T05:00:00.000Z',
  ...overrides,
});

const LISTS: SearchOptionsResponse = {
  departures: ['Алматы'],
  countries: ['Вьетнам'],
  resorts: ['Фукуок'],
  meals: [],
  stars: [],
  suppliers: [
    { code: 'kompas', name: 'Kompas' },
    { code: 'crystal', name: 'Crystal Bay' },
  ],
} as unknown as SearchOptionsResponse;

const recheck = (status: RecheckResponse['status'], newPrice: number | null): RecheckResponse => ({
  offerId: OFFER_ID,
  status,
  price: 1500,
  currency: 'USD',
  newPrice,
  newCurrency: newPrice === null ? null : 'USD',
  newPriceKgs: null,
  kgsRate: null,
  error: null,
  checkedAt: '2026-12-08T05:00:00.000Z',
});

describe('the words of «Избранное»', () => {
  it('names a search by itself', () => {
    expect(datesShort('2026-12-08', '2026-12-17')).toBe('8–17.12');
    expect(datesShort('2026-12-28', '2027-01-05')).toBe('28.12–05.01');
    expect(defaultSearchName({ ...QUERY, checkIn: { from: '2026-12-08', to: '2026-12-17' } })).toBe(
      'Фукуок, вылет Алматы, 8–17.12, 2 взр.',
    );
  });

  it('fills the form of a saved search, the suppliers not named unticked', () => {
    const values = formValuesOf(
      {
        ...QUERY,
        budget: { max: 3000, currency: 'USD' },
        mealFrom: 'breakfast',
        suppliers: ['kompas'],
      },
      ['kompas', 'crystal'],
    );
    expect(values).toMatchObject({
      departure: 'Алматы',
      country: 'Вьетнам',
      resorts: ['Фукуок'],
      nightsFrom: '7',
      nightsTo: '10',
      adults: '2',
      budget: '3000',
      mealFrom: 'breakfast',
      skippedSuppliers: ['crystal'],
    });
  });

  it('knows the passed: the search of days begun, the tours at the bottom', () => {
    const today = bishkekDate(0);
    expect(searchPassed({ checkIn: { from: bishkekDate(-1), to: bishkekDate(3) } }, today)).toBe(
      true,
    );
    expect(searchPassed({ checkIn: { from: today, to: bishkekDate(3) } }, today)).toBe(false);
    const passed = tour({
      id: OTHER_TOUR,
      savedAt: '2026-12-07T05:00:00.000Z',
      offer: { ...OFFER, checkIn: bishkekDate(-2) },
    });
    const ahead = tour();
    expect(shownTours([passed, ahead], today, '', null, () => '').map((one) => one.id)).toEqual([
      TOUR_ID,
      OTHER_TOUR,
    ]);
    expect(shownTours([passed, ahead], today, 'cuu', null, () => '')).toHaveLength(2);
    expect(shownTours([passed, ahead], today, 'нет такого', null, () => '')).toEqual([]);
  });

  it('searches the like of a tour no more: its resort, its nights, its party, from tomorrow', () => {
    const today = bishkekDate(0);
    const form = similarForm(tour({ offer: { ...OFFER, checkIn: bishkekDate(-5) } }), today);
    expect(form).toMatchObject({
      departure: 'Алматы',
      country: 'Вьетнам',
      resorts: ['Фукуок'],
      nightsFrom: '9',
      nightsTo: '9',
      adults: '2',
      stars: ['4'],
      checkInFrom: bishkekDate(1),
    });
  });
});

describe('«Избранное» (stage 10, part 63)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the tours and the searches with their counts, and checks a price: the same, changed, gone', async () => {
    const api = signedIn();
    api.on('GET', '/favourites/tours', { status: 200, body: { tours: [tour()] } });
    api.on('GET', '/favourites/searches', { status: 200, body: { searches: [savedSearch()] } });
    const { user } = renderApp('/favourites');

    expect(await screen.findByRole('tab', { name: 'Туры (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Поиски (1)' })).toBeInTheDocument();
    expect(await screen.findByText('Cuu Long Hotel Phu Quoc')).toBeInTheDocument();

    for (const [answer, text] of [
      [recheck('same', 1500), /Цена та же/],
      [recheck('changed', 1700), /была 1\s?500.*стала 1\s?700/],
      [recheck('unavailable', null), /Тура больше нет/],
    ] as const) {
      api.on('POST', `/favourites/tours/${TOUR_ID}/recheck`, { status: 200, body: answer });
      await user.click(screen.getByRole('button', { name: 'Проверить цену' }));
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Искать похожие' })).toBeInTheDocument();

    // Removed with one confirming button.
    api.on('DELETE', `/favourites/tours/${TOUR_ID}`, { status: 204 });
    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Удалить' }));
    await waitFor(() =>
      expect(calls(api, `DELETE /api/favourites/tours/${TOUR_ID}`)).toHaveLength(1),
    );

    await user.click(screen.getByRole('tab', { name: 'Поиски (1)' }));
    expect(await screen.findByText('Фукуок, вылет Алматы')).toBeInTheDocument();
  });

  it('opens a saved tour whose search is gone: its window asks the saved tour, not the offer', async () => {
    const api = signedIn();
    api.on('GET', '/favourites/tours', { status: 200, body: { tours: [tour()] } });
    api.on('GET', '/favourites/searches', { status: 200, body: { searches: [] } });
    api.on('GET', `/favourites/tours/${TOUR_ID}`, { status: 200, body: tour() });
    const { user } = renderApp('/favourites');
    await user.click(await screen.findByRole('button', { name: 'Открыть' }));

    const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
    expect(await dialog.findByText(/цена на тот момент/)).toBeInTheDocument();
    expect(dialog.getByText(/показан сохранённый снимок/)).toBeInTheDocument();
    await waitFor(() =>
      expect(calls(api, `GET /api/favourites/tours/${TOUR_ID}/contents`).length).toBeGreaterThan(0),
    );
    expect(calls(api, `GET /api/offers/${OFFER_ID}/contents`)).toHaveLength(0);
    // The lead waits for a recheck.
    expect(dialog.getByText(/Заявка — после проверки цены/)).toBeInTheDocument();
  });

  it('opens a saved search: the form filled and searched again', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('GET', `/favourites/searches/${SEARCH_ID}`, { status: 200, body: savedSearch() });
    api.on('GET', '/favourites/tours', { status: 200, body: { tours: [] } });
    api.on('POST', '/search', {
      status: 200,
      body: { kind: 'unavailable', reason: 'no_suppliers' },
    });
    renderApp(`/search?saved=${SEARCH_ID}`);
    await waitFor(() => expect(calls(api, 'POST /api/search')).toHaveLength(1));
    const [call] = calls(api, 'POST /api/search');
    expect(call!.body).toMatchObject({
      departure: 'Алматы',
      country: 'Вьетнам',
      suppliers: ['kompas'],
    });
    expect(await screen.findByText(/Сохранённый поиск: Фукуок, вылет Алматы/)).toBeInTheDocument();
  });

  it('does not search a saved search whose days passed', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('GET', `/favourites/searches/${SEARCH_ID}`, {
      status: 200,
      body: savedSearch({
        params: { ...QUERY, checkIn: { from: bishkekDate(-5), to: bishkekDate(-1) } },
      }),
    });
    renderApp(`/search?saved=${SEARCH_ID}`);
    expect(await screen.findByText(/Даты прошли, выберите новые/)).toBeInTheDocument();
    expect(calls(api, 'POST /api/search')).toHaveLength(0);
  });
});
