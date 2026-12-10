import type {
  OfferSummary,
  PanelHotel,
  PanelOffer,
  SearchPanelResponse,
  SearchResults,
  SearchSupplierStatus,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bishkekDate } from '../search/search-form-values.js';
import { type FetchMock, type MockResponse, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/*
 * Every variant of a hotel (stage 10, part 84 — the owner, 2026-12-10: Kompas without grouping
 * lists a row a tour, meal and room of Al Maha Regency, «вот на компасе много вариантов а у нас
 * только 1»): loaded at the first opening of a card by hand, once, two hotels at a time, never by
 * «Развернуть все»; a failure quiet with «Повторить»; a search of the hotels named has them all
 * and says when the supplier has more. The look of a row of the variants is as it was (the owner,
 * 2026-12-10: «не надо красить зеленым как в компамс»).
 */

/** A manager without the admin role: the rows of the answers of part 83 are not asked. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const MORE_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e00';
const CHECK_IN = bishkekDate(30);
const AL_MAHA = 'k:almaha';
const AL_MAHA_NAME = 'Al Maha Regency Hotel Suites*';
const AIR_ARABIA = 'AE: Шарджа из Алматы (Air Arabia)';
const FLYDUBAI = 'AE: Дубай из Алматы (BLOCK: Flydubai)';

const id = (n: number) => `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`;

const summary = (n: number): OfferSummary => ({
  id: id(n),
  supplier: 'kompas',
  hotel: AL_MAHA_NAME,
  resort: 'Sharjah',
  stars: 2,
  category: '2*',
  room: 'Studio suite',
  meal: 'ROOM ONLY',
  checkIn: CHECK_IN,
  nights: 5,
  adults: 2,
  childrenAges: [],
  price: 1103.27,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});

const variant = (n: number, fields: Partial<PanelOffer> = {}): PanelOffer => ({
  ...summary(n),
  hotelKey: AL_MAHA,
  flightKind: 'charter',
  program: AIR_ARABIA,
  flight: null,
  mealClass: 'room_only',
  charges: null,
  placement: null,
  childBed: null,
  ...fields,
});

/** The owner's photo of Kompas of 2026-12-10: nine rows of Al Maha Regency, cheapest first. */
const NINE: PanelOffer[] = [
  variant(11),
  variant(12, { price: 1148, program: FLYDUBAI }),
  variant(13, { price: 1179, meal: 'BB', mealClass: 'breakfast' }),
  variant(14, { price: 1224, meal: 'BB', mealClass: 'breakfast', program: FLYDUBAI }),
  variant(15, { price: 1225, room: 'ONE BEDROOM SUITE' }),
  variant(16, { price: 1256, meal: 'HB', mealClass: 'half_board' }),
  variant(17, { price: 1270, room: 'ONE BEDROOM SUITE', program: FLYDUBAI }),
  variant(18, { price: 1300, meal: 'HB', mealClass: 'half_board', program: FLYDUBAI }),
  variant(19, { price: 1301, room: 'ONE BEDROOM SUITE', meal: 'BB', mealClass: 'breakfast' }),
];

const hotel = (key: string, name: string, fields: Partial<PanelHotel> = {}): PanelHotel => ({
  key,
  name,
  stars: 2,
  category: '2*',
  resort: 'Sharjah',
  rating: null,
  reviews: null,
  photos: [],
  description: null,
  agency: null,
  beachLine: null,
  ...fields,
});

const HOTELS: PanelHotel[] = [
  hotel(AL_MAHA, AL_MAHA_NAME),
  hotel('k:copthorne', 'Copthorne Hotel Sharjah*', { stars: 4, category: '4*' }),
  hotel('k:gss', 'GSS Palace Hotel*', { stars: 3, category: '3*', resort: 'Deira' }),
];

/** The search as the owner's photo of our page: one row a hotel. */
const FIRST: PanelOffer[] = [
  variant(1),
  variant(2, {
    hotelKey: 'k:copthorne',
    hotel: 'Copthorne Hotel Sharjah*',
    price: 1179,
    room: 'SUPERIOR ROOM',
    meal: 'BB',
    mealClass: 'breakfast',
  }),
  variant(3, {
    hotelKey: 'k:gss',
    hotel: 'GSS Palace Hotel*',
    resort: 'Deira',
    price: 1184,
    room: 'STANDARD ROOM',
  }),
];

const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 3,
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
  searchedAt: '2026-12-10T05:00:00.000Z',
  suppliers: [STATUS],
  total: FIRST.length,
  offers: FIRST,
};

const PANEL: SearchPanelResponse = {
  searchId: SEARCH_ID,
  query: {
    departure: 'Бишкек',
    country: 'Вьетнам',
    resorts: [],
    checkIn: { from: CHECK_IN, to: CHECK_IN },
    nights: { from: 5, to: 5 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  },
  partial: false,
  searchedAt: RESULTS.searchedAt,
  suppliers: RESULTS.suppliers,
  hotels: HOTELS,
  offers: FIRST,
  truncated: false,
};

/** The answer of «Варианты» of the hotel `key`: the search of the hotel. */
const morePanel = (key: string, offers: PanelOffer[]): SearchPanelResponse => ({
  ...PANEL,
  searchId: MORE_ID,
  hotels: HOTELS.filter((one) => one.key === key),
  offers,
});

function signedIn(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: STAFF });
  api.on('GET', '/search/options', (_init, url) => ({
    status: 200,
    body: {
      departures: ['Бишкек'],
      countries: url.searchParams.get('departure') === null ? [] : ['Вьетнам'],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [{ code: 'kompas', name: 'Kompas' }],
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
  api.on('POST', `/searches/${MORE_ID}/charges`, { status: 200, body: { charges: {} } });
  return api;
}

/** The requests of «Варианты» of a hotel made so far. */
const hotelMore = (api: FetchMock) =>
  api.calls().filter((call) => call.route === `POST /api/searches/${SEARCH_ID}/hotel-more`);

async function chooseVietnam(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));
}

/** Searches and gives the card of Al Maha Regency. */
async function search(user: ReturnType<typeof renderApp>['user']) {
  await chooseVietnam(user);
  await user.click(screen.getByRole('button', { name: 'Найти туры' }));
  return within(await screen.findByRole('article', { name: AL_MAHA_NAME }));
}

const open = (name: string) => ({ name: `Показать варианты: ${name}` });

describe('every variant of a hotel under its card (stage 10, part 84)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads every variant at the first opening of the card, once: the nine rows of Kompas', async () => {
    const api = signedIn();
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: morePanel(AL_MAHA, NINE),
    });
    const { user } = renderApp('/search');
    const card = await search(user);
    expect(card.getByRole('button', open(AL_MAHA_NAME))).toHaveTextContent('Варианты (1)');

    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    const table = within(card.getByRole('table', { name: /Al Maha/ }));
    // The head and nine rows: the search's own row and its twin of the load are one.
    expect(table.getAllByRole('row')).toHaveLength(10);
    expect(
      table
        .getAllByRole('button', { name: /^Открыть тур/ })
        .map((button) => button.textContent?.replace(/\s/gu, '')),
    ).toEqual(['1103,27USD', ...NINE.slice(1).map((one) => `${String(one.price)}USD`)]);
    expect(hotelMore(api)).toHaveLength(1);
    expect(hotelMore(api)[0]?.body).toEqual({ hotelKey: AL_MAHA });
    expect(card.getByRole('button', { name: 'Обновить варианты' })).toBeInTheDocument();

    await user.click(card.getByRole('button', { name: `Скрыть варианты: ${AL_MAHA_NAME}` }));
    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(1);
  });

  it('loads nothing by «Развернуть все»: a card opened so loads by its button', async () => {
    const api = signedIn();
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: morePanel(AL_MAHA, NINE),
    });
    const { user } = renderApp('/search');
    const card = await search(user);

    await user.click(screen.getByRole('button', { name: 'Развернуть все' }));

    expect(await card.findByRole('button', { name: 'Загрузить все варианты' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Загрузить все варианты' })).toHaveLength(3);
    expect(hotelMore(api)).toHaveLength(0);

    await user.click(card.getByRole('button', { name: 'Загрузить все варианты' }));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(1);
  });

  it('tells a failure quietly, with «Повторить»', async () => {
    const api = signedIn();
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    const { user } = renderApp('/search');
    const card = await search(user);

    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(await card.findByText(/^Не удалось загрузить варианты отеля\./)).toBeInTheDocument();
    expect(card.queryByRole('alert')).toBeNull();
    expect(card.queryByRole('button', { name: 'Обновить варианты' })).toBeNull();

    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: morePanel(AL_MAHA, NINE),
    });
    await user.click(card.getByRole('button', { name: 'Повторить' }));

    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(2);
  });

  it('loads two hotels at a time, the third when one has answered', async () => {
    const api = signedIn();
    const answers: ((reply: MockResponse) => void)[] = [];
    api.on(
      'POST',
      `/searches/${SEARCH_ID}/hotel-more`,
      () => new Promise<MockResponse>((resolve) => answers.push(resolve)),
    );
    const { user } = renderApp('/search');
    const first = await search(user);
    const second = within(screen.getByRole('article', { name: 'Copthorne Hotel Sharjah*' }));
    const third = within(screen.getByRole('article', { name: 'GSS Palace Hotel*' }));

    await user.click(first.getByRole('button', open(AL_MAHA_NAME)));
    await user.click(second.getByRole('button', open('Copthorne Hotel Sharjah*')));
    await user.click(third.getByRole('button', open('GSS Palace Hotel*')));

    await waitFor(() => expect(hotelMore(api)).toHaveLength(2));
    expect(third.getByText('Загружаем все варианты отеля…')).toBeInTheDocument();

    answers[0]!({ status: 200, body: morePanel(AL_MAHA, NINE) });

    await waitFor(() => expect(hotelMore(api)).toHaveLength(3));
    expect(hotelMore(api).map((call) => (call.body as { hotelKey: string }).hotelKey)).toEqual([
      AL_MAHA,
      'k:copthorne',
      'k:gss',
    ]);
    answers[1]!({ status: 200, body: morePanel('k:copthorne', [FIRST[1]!]) });
    answers[2]!({ status: 200, body: morePanel('k:gss', [FIRST[2]!]) });
    expect(await third.findByText('Показано вариантов: 1')).toBeInTheDocument();
  });

  it('asks the suppliers anew by «Обновить варианты», not the cache', async () => {
    const api = signedIn();
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: morePanel(AL_MAHA, NINE),
    });
    const { user } = renderApp('/search');
    const card = await search(user);
    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));
    expect(await card.findByText('Показано вариантов: 9')).toBeInTheDocument();

    await user.click(card.getByRole('button', { name: 'Обновить варианты' }));

    await waitFor(() => expect(hotelMore(api)).toHaveLength(2));
    expect(hotelMore(api).map((call) => call.body)).toEqual([
      { hotelKey: AL_MAHA },
      { hotelKey: AL_MAHA, fresh: true },
    ]);
  });

  it('starts no load waiting once the search is left', async () => {
    const api = signedIn();
    const answers: ((reply: MockResponse) => void)[] = [];
    api.on(
      'POST',
      `/searches/${SEARCH_ID}/hotel-more`,
      () => new Promise<MockResponse>((resolve) => answers.push(resolve)),
    );
    const { user, unmount } = renderApp('/search');
    const first = await search(user);
    const second = within(screen.getByRole('article', { name: 'Copthorne Hotel Sharjah*' }));
    const third = within(screen.getByRole('article', { name: 'GSS Palace Hotel*' }));
    await user.click(first.getByRole('button', open(AL_MAHA_NAME)));
    await user.click(second.getByRole('button', open('Copthorne Hotel Sharjah*')));
    await user.click(third.getByRole('button', open('GSS Palace Hotel*')));
    await waitFor(() => expect(hotelMore(api)).toHaveLength(2));

    unmount();
    answers[0]!({ status: 200, body: morePanel(AL_MAHA, NINE) });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(hotelMore(api)).toHaveLength(2);
  });

  it('loads nothing more of a search of the hotels named, and tells when the supplier has more', async () => {
    const api = signedIn();
    api.on('GET', '/search/hotel-list', {
      status: 200,
      body: {
        hotels: [
          {
            key: AL_MAHA,
            name: AL_MAHA_NAME,
            stars: '2*',
            resort: 'Sharjah',
            aliases: [],
            agency: null,
            at: [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01', hotelExternalId: '1001' }],
          },
        ],
        truncated: false,
      },
    });
    const statuses = [{ ...STATUS, requests: 3, offers: 9, pagesUnread: 2 }];
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, suppliers: statuses, total: 9, offers: NINE },
    });
    api.on('GET', `/searches/${SEARCH_ID}/panel`, {
      status: 200,
      body: { ...PANEL, suppliers: statuses, hotels: [HOTELS[0]!], offers: NINE },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await user.click(await screen.findByRole('checkbox', { name: /^Al Maha/ }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    const card = within(await screen.findByRole('article', { name: AL_MAHA_NAME }));

    expect(
      screen.getByText(
        'Варианты выбранных отелей показаны не все (9): у поставщика есть ещё — сузьте даты.',
      ),
    ).toBeInTheDocument();
    await user.click(card.getByRole('button', open(AL_MAHA_NAME)));

    expect(within(card.getByRole('table', { name: /Al Maha/ })).getAllByRole('row')).toHaveLength(
      10,
    );
    expect(card.getByRole('button', { name: 'Обновить варианты' })).toBeInTheDocument();
    expect(hotelMore(api)).toHaveLength(0);
    const body = api.calls().find((call) => call.route === 'POST /api/search')?.body as {
      hotels?: { key: string }[];
    };
    expect(body.hotels?.map((one) => one.key)).toEqual([AL_MAHA]);
  });
});
