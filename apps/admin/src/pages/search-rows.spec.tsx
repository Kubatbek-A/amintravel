import type {
  OfferSummary,
  PanelOffer,
  SearchPanelResponse,
  SearchResults,
  SearchRowSample,
  SearchRowsResponse,
  SearchSupplierStatus,
} from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bishkekDate } from '../search/search-form-values.js';
import { SEARCH_LOOK } from '../theme.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/*
 * What each supplier's answers to a search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas not in «Поиск туров»): the counts in the summary of the suppliers, why rows
 * were dropped, the window of the dropped with a search by the hotel — an administrator's alone.
 */

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const CHECK_IN = bishkekDate(30);

const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Ttc Lotus',
  resort: 'Фукуок',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: CHECK_IN,
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1909,
  currency: 'USD',
  priceKgs: 1909 * 87.5,
  kgsRate: 87.5,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};

const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 1,
  narrowed: false,
  busy: false,
  error: null,
  skipReason: null,
};

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: '2026-10-08T05:00:00.000Z',
  suppliers: [STATUS, { ...STATUS, supplier: 'crystalbay', name: 'Crystal Bay', offers: 0 }],
  total: 1,
  offers: [OFFER],
};

const PANEL_OFFER: PanelOffer = {
  ...OFFER,
  hotelKey: 'k:lotus',
  flightKind: 'charter',
  program: 'VN: Фукуок из Бишкека (BLOCK)',
  flight: null,
  mealClass: 'breakfast',
  charges: null,
  placement: null,
  childBed: null,
};

const PANEL: SearchPanelResponse = {
  searchId: SEARCH_ID,
  query: {
    departure: 'Бишкек',
    country: 'Вьетнам',
    resorts: [],
    checkIn: { from: CHECK_IN, to: CHECK_IN },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  },
  partial: false,
  searchedAt: RESULTS.searchedAt,
  suppliers: RESULTS.suppliers,
  hotels: [
    {
      key: 'k:lotus',
      name: 'Ttc Lotus',
      stars: 4,
      category: '4*',
      resort: 'Фукуок',
      rating: null,
      reviews: null,
      photos: [],
      description: null,
      agency: null,
      beachLine: null,
    },
  ],
  offers: [PANEL_OFFER],
  truncated: false,
};

const sample = (
  hotel: string,
  reason: SearchRowSample['reason'],
  fields: Partial<SearchRowSample> = {},
): SearchRowSample => ({
  reason,
  field: null,
  hotel,
  category: '4*',
  resort: 'Sharjah',
  room: 'STANDARD ROOM',
  meal: 'ROOM ONLY',
  checkIn: '2027-01-13',
  nights: 5,
  price: 1184,
  currency: 'USD',
  tour: 'AE: Шарджа из Алматы (Air Arabia)',
  raw: { stopSale: '""', stopSpog: '"1"' },
  ...fields,
});

/** The owner's photo of Kompas of 2026-12-10, as our search would have dropped its rows. */
const ROWS: SearchRowsResponse = {
  searchId: SEARCH_ID,
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      report: {
        rows: 6,
        kept: 1,
        reasons: { stop_spog: 2, hotel_no_rooms: 1, stop_flag: 1, unreadable: 1 },
        unreadable: { townKey: 1 },
        oddFlags: { 'stopSale="Y" stopSpog=""': 1 },
        dynamic: true,
        pages: { read: 1, total: 6 },
        samples: [
          sample('Al Maha Regency Hotel Suites*', 'stop_spog', { category: '2*', price: 1148 }),
          sample('Queen Elizabeth 2 Hotel*', 'stop_spog', { resort: 'Bur Dubai', meal: 'BB' }),
          sample('GSS Palace Hotel*', 'hotel_no_rooms', {
            category: '3*',
            resort: 'Deira',
            raw: { hotelAvailability: '"NNNN"' },
          }),
          sample('Copthorne Hotel Sharjah*', 'stop_flag', {
            meal: 'BB',
            raw: { stopSale: '"Y"', stopSpog: '""' },
          }),
          sample('Al Seef Hotel*', 'unreadable', { field: 'townKey', resort: '', raw: {} }),
        ],
      },
    },
    { supplier: 'crystalbay', name: 'Crystal Bay', report: null },
  ],
};

function signedIn(who: typeof MANAGER | typeof STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: who });
  api.on('GET', '/search/options', (_init, url) => ({
    status: 200,
    body: {
      departures: ['Бишкек'],
      countries: url.searchParams.get('departure') === null ? [] : ['Вьетнам'],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [
        { code: 'kompas', name: 'Kompas' },
        { code: 'crystalbay', name: 'Crystal Bay' },
      ],
      unavailable: null,
    },
  }));
  api.on('GET', '/search/hotel-list', { status: 200, body: { hotels: [], truncated: false } });
  api.on('GET', '/search/departure-prices', (_init, url) => ({
    status: 200,
    body: { month: url.searchParams.get('month'), days: [], suppliers: [] },
  }));
  api.on('POST', '/search', { status: 200, body: RESULTS });
  api.on('GET', `/searches/${SEARCH_ID}/panel`, { status: 200, body: PANEL });
  api.on('POST', `/searches/${SEARCH_ID}/charges`, { status: 200, body: { charges: {} } });
  api.on('GET', `/searches/${SEARCH_ID}/rows`, { status: 200, body: ROWS });
  return api;
}

/** A phone: the media query of SEARCH_LOOK.phone matches, no other does. */
function onPhone(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === SEARCH_LOOK.phone,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

/** Searches Vietnam from Bishkek and waits for the card. */
async function search(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));
  await user.click(screen.getByRole('button', { name: 'Найти туры' }));
  await screen.findByRole('article', { name: 'Ttc Lotus' });
}

describe('the rows of the answers of the suppliers in «Поиск туров» (stage 10, part 83)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows an administrator what came of each supplier and why rows were dropped', async () => {
    signedIn(MANAGER);
    const { user } = renderApp('/search');
    await search(user);

    const rows = within(await screen.findByRole('group', { name: 'Строки ответов поставщиков' }));
    expect(rows.getByText('строк пришло: 6, показано: 1, отброшено: 5')).toBeInTheDocument();
    expect(rows.getByText('остановлено спецпредложение (stopSpog): 2')).toBeInTheDocument();
    expect(rows.getByText('нет мест в отеле: 1')).toBeInTheDocument();
    expect(
      rows.getByText('флаг остановки неожиданного вида — считается остановкой: 1'),
    ).toBeInTheDocument();
    expect(
      rows.getByText('флаг остановки неожиданного вида stopSale="Y" stopSpog="": 1'),
    ).toBeInTheDocument();
    expect(rows.getByText('не прочитана, поле townKey: 1')).toBeInTheDocument();
    expect(
      rows.getByText('У поставщика есть динамические туры: мы их не запрашиваем'),
    ).toBeInTheDocument();
    expect(rows.getByText('Прочитано страниц: 1 из 6')).toBeInTheDocument();
    // A supplier the search kept no rows of is not named.
    expect(rows.queryByText('Crystal Bay')).toBeNull();
  });

  it('lists the dropped rows in a window, found by the name of the hotel', async () => {
    signedIn(MANAGER);
    const { user } = renderApp('/search');
    await search(user);

    await user.click(await screen.findByRole('button', { name: 'Отброшенные варианты' }));
    const window = within(await screen.findByRole('dialog', { name: 'Отброшенные варианты' }));
    // The head and the five rows.
    expect(window.getAllByRole('row')).toHaveLength(6);
    expect(window.getByText('Показано 5 из 5.')).toBeInTheDocument();

    const field = window.getByRole('textbox', { name: 'Название отеля' });
    await user.type(field, 'gss');
    expect(window.getAllByRole('row')).toHaveLength(2);
    const row = within(window.getAllByRole('row')[1]!);
    expect(row.getByText('GSS Palace Hotel*')).toBeInTheDocument();
    expect(row.getByText('3* · Deira')).toBeInTheDocument();
    expect(row.getByText('STANDARD ROOM / ROOM ONLY')).toBeInTheDocument();
    expect(row.getByText('2027-01-13, ночей: 5')).toBeInTheDocument();
    expect(row.getByText('1 184 USD')).toBeInTheDocument();
    expect(row.getByText('нет мест в отеле')).toBeInTheDocument();
    expect(row.getByText('hotelAvailability="NNNN"')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, 'AL SEEF');
    expect(window.getByText('не прочитана, поле townKey')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, 'Hilton');
    expect(window.getByText('Ничего не найдено')).toBeInTheDocument();
    expect(window.queryAllByRole('row')).toHaveLength(0);
  });

  it('asks nothing of it for a manager and shows none', async () => {
    const api = signedIn(STAFF);
    const { user } = renderApp('/search');
    await search(user);

    expect(screen.getByRole('region', { name: 'Поставщики' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Строки ответов поставщиков' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Отброшенные варианты' })).toBeNull();
    expect(
      api.calls().filter((call) => call.route === `GET /api/searches/${SEARCH_ID}/rows`),
    ).toHaveLength(0);
  });

  it('lists the dropped rows as cards on a phone: no table that hides the reason', async () => {
    onPhone();
    signedIn(MANAGER);
    const { user } = renderApp('/search');
    await search(user);

    // On a phone the summary is switched on in the drawer of the sorting.
    await user.click(await screen.findByRole('button', { name: 'Сортировка' }));
    await user.click(await screen.findByRole('button', { name: 'Сводка по поставщикам' }));
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Отброшенные варианты' }));
    const window = within(await screen.findByRole('dialog', { name: 'Отброшенные варианты' }));
    expect(window.queryByRole('table')).toBeNull();
    expect(window.getAllByText('остановлено спецпредложение (stopSpog)')).toHaveLength(2);
    expect(window.getAllByText('stopSale="" stopSpog="1"').length).toBeGreaterThan(0);
  });

  it('shows the rows of a search that found nothing, on a phone too', async () => {
    onPhone();
    const api = signedIn(MANAGER);
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, total: 0, offers: [] },
    });
    api.on('GET', `/searches/${SEARCH_ID}/panel`, {
      status: 200,
      body: { ...PANEL, offers: [], hotels: [] },
    });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
    const rows = within(await screen.findByRole('group', { name: 'Строки ответов поставщиков' }));
    expect(rows.getByText('строк пришло: 6, показано: 1, отброшено: 5')).toBeInTheDocument();
  });

  it('tells an administrator that a search of a manager has no rows, and what to do', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', `/searches/${SEARCH_ID}/rows`, {
      status: 200,
      body: {
        ...ROWS,
        suppliers: ROWS.suppliers.map((one) => ({ ...one, report: null })),
      },
    });
    const { user } = renderApp('/search');
    await search(user);

    expect(
      await screen.findByText(
        'Отчёт о строках есть только у поиска, который запустил администратор: нажмите «Найти туры» ещё раз',
      ),
    ).toBeInTheDocument();
  });
});
