import type {
  OfferSummary,
  PanelHotel,
  PanelOffer,
  RecheckResponse,
  SearchOptionsResponse,
  SearchPanelResponse,
  SearchResults,
  SearchSupplierStatus,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime, formatDay } from '../format.js';
import { bishkekDate } from '../search/search-form-values.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { CUSTOMER, customerCard, withCustomer } from '../test/customers.js';
import { AT, customer } from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/*
 * The «Поиск туров» section (stage 4; rebuilt in stage 10, part 45 — the owner, 2026-12-01: «как
 * поиск на tourvisor.ru»): the form, who has answered while the search runs, the summary of the
 * suppliers, the hotels as cards with the variants of every supplier, the filters and the order
 * without a new search, the required extras in the price, «Найти больше туров», the window of a tour.
 */

/** A manager without the admin role: the search is theirs too. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const MORE_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e00';
const SEARCHED_AT = '2026-10-08T05:00:00.000Z';
const CHECKED_AT = '2026-10-08T05:10:00.000Z';
const CHECK_IN = bishkekDate(30);
const KOMPAS_LOTUS = 'k:lotus';

const offer = (n: number, fields: Partial<OfferSummary> = {}): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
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
  flightThere: 'few',
  flightBack: 'request',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
  ...fields,
});

const panelOffer = (base: OfferSummary, fields: Partial<PanelOffer> = {}): PanelOffer => ({
  ...base,
  hotelKey: KOMPAS_LOTUS,
  flightKind: 'charter',
  program: 'VN: Фукуок из Бишкека (BLOCK)',
  flight: null,
  mealClass: 'breakfast',
  charges: null,
  ...fields,
});

const status = (
  supplier: string,
  fields: Partial<SearchSupplierStatus> = {},
): SearchSupplierStatus => ({
  supplier,
  name: supplier === 'kompas' ? 'Kompas' : 'Crystal Bay',
  outcome: 'ok',
  requests: 2,
  offers: 2,
  narrowed: false,
  busy: false,
  error: null,
  skipReason: null,
  ...fields,
});

/** Ttc Lotus at both suppliers (Kompas cheaper), Sea Star at Crystal Bay only, room only. */
const LOTUS_KOMPAS = offer(1);
const LOTUS_CRYSTAL = offer(2, {
  supplier: 'crystalbay',
  hotel: 'TTC Lotus Phu Quoc',
  price: 2100,
  priceKgs: 2100 * 87.5,
  room: 'Deluxe',
});
const STAR = offer(3, {
  supplier: 'crystalbay',
  hotel: 'Sea Star',
  resort: 'Дуонг Донг',
  stars: 3,
  category: '3*',
  price: 2500,
  priceKgs: 2500 * 87.5,
  meal: 'RO',
});

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: SEARCHED_AT,
  suppliers: [status('kompas', { offers: 1 }), status('crystalbay')],
  total: 3,
  offers: [LOTUS_KOMPAS, LOTUS_CRYSTAL, STAR],
};

const hotel = (key: string, fields: Partial<PanelHotel>): PanelHotel => ({
  key,
  name: key,
  stars: 4,
  category: '4*',
  resort: 'Фукуок',
  rating: null,
  reviews: null,
  photos: [],
  description: null,
  agency: null,
  beachLine: null,
  ...fields,
});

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
  searchedAt: SEARCHED_AT,
  suppliers: RESULTS.suppliers,
  hotels: [
    hotel(KOMPAS_LOTUS, {
      name: 'Ttc Lotus',
      rating: 8.6,
      reviews: 412,
      photos: ['https://img.example/lotus.jpg'],
      description: 'Отель у моря, рядом рынок.',
      agency: { mark: 'first', note: null },
    }),
    hotel('c:star', { name: 'Sea Star', stars: 3, category: '3*', resort: 'Дуонг Донг' }),
  ],
  offers: [
    panelOffer(LOTUS_KOMPAS),
    panelOffer(LOTUS_CRYSTAL, { flightKind: 'regular', program: 'VN: Phu Quoc GDS' }),
    panelOffer(STAR, { hotelKey: 'c:star', mealClass: 'room_only', program: null }),
  ],
  truncated: false,
};

const NO_LISTS: SearchOptionsResponse = {
  departures: [],
  countries: [],
  resorts: [],
  meals: [],
  stars: [],
  suppliers: [],
  unavailable: null,
};

/** The lists the server gives for the city and the country of the query string. */
function optionsFor(url: URL): SearchOptionsResponse {
  const departure = url.searchParams.get('departure');
  const country = url.searchParams.get('country');
  return {
    ...NO_LISTS,
    departures: ['Бишкек', 'Ош'],
    meals: ['AI', 'UAI'],
    suppliers: [
      { code: 'kompas', name: 'Kompas' },
      { code: 'crystalbay', name: 'Crystal Bay' },
    ],
    ...(departure === 'Бишкек' ? { countries: ['Вьетнам', 'Турция'] } : {}),
    ...(departure === 'Бишкек' && country !== null
      ? { resorts: ['Фукуок', 'Дуонг Донг'], stars: [3, 4] }
      : {}),
  };
}

function signedIn(who: typeof MANAGER | typeof STAFF = STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: who });
  api.on('GET', '/search/options', (_init, url) => ({ status: 200, body: optionsFor(url) }));
  api.on('POST', `/searches/${SEARCH_ID}/charges`, { status: 200, body: { charges: {} } });
  return api;
}

/** The search answers RESULTS, its page PANEL (or `panel`). */
function answers(api: FetchMock, panel: SearchPanelResponse = PANEL, results = RESULTS) {
  api.on('POST', '/search', { status: 200, body: results });
  api.on('GET', `/searches/${results.searchId}/panel`, { status: 200, body: panel });
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);

/** Opens the section and chooses Bishkek and Vietnam. */
async function chooseVietnam(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));
}

/** Searches and waits for the cards. */
async function searchVietnam(user: ReturnType<typeof renderApp>['user']) {
  await chooseVietnam(user);
  await user.click(screen.getByRole('button', { name: 'Найти туры' }));
  return screen.findByRole('article', { name: 'Ttc Lotus' });
}

const summaryBlock = () => within(screen.getByRole('region', { name: 'Поставщики' }));

describe('the «Поиск туров» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of a manager without the admin role, and of an administrator', async () => {
    for (const who of [STAFF, MANAGER]) {
      signedIn(who);
      const { user, unmount } = renderApp('/');

      await user.click(await screen.findByRole('link', { name: 'Поиск туров' }));

      expect(await screen.findByRole('heading', { name: 'Поиск туров' })).toBeInTheDocument();
      unmount();
      vi.unstubAllGlobals();
    }
  });

  it('offers the countries of the chosen city, then the resorts and stars of the country, and the suppliers', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');

    await chooseVietnam(user);
    await user.click(screen.getByRole('combobox', { name: 'Курорты' }));

    expect(await screen.findByRole('option', { name: 'Дуонг Донг' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '3★' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Kompas' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Crystal Bay' })).toBeChecked();
    expect(requests(api, 'GET /api/search/options').map((call) => call.search)).toContain(
      `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`,
    );
  });

  it('searches with what the form says: the meal level, the suppliers ticked, an id of its progress', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await user.click(screen.getByRole('checkbox', { name: '4★' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Детей' }), '1');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Возраст ребёнка 1' }), '6');
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), '2500');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Питание' }), 'breakfast');
    await user.click(screen.getByRole('checkbox', { name: 'Crystal Bay' }));

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    await screen.findByRole('article', { name: 'Ttc Lotus' });
    const { progressId, ...body } = requests(api, 'POST /api/search')[0]?.body as {
      progressId: string;
    };
    expect(progressId).toMatch(/^[0-9a-f-]{36}$/);
    expect(body).toEqual({
      departure: 'Бишкек',
      country: 'Вьетнам',
      resorts: [],
      checkIn: { from: bishkekDate(1), to: bishkekDate(7) },
      nights: { from: 7, to: 9 },
      adults: 2,
      childrenAges: [6],
      meals: [],
      stars: [4],
      budget: { max: 2500, currency: 'USD' },
      mealFrom: 'breakfast',
      suppliers: ['kompas'],
    });
  });

  it('shows one card of a hotel of both suppliers, «от» its best, with the variants of both', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    const card = within(await searchVietnam(user));

    expect(card.getByText('1 909 USD')).toBeInTheDocument();
    expect(card.getByText('≈ 167 038 сом')).toBeInTheDocument();
    expect(card.getByText('Отель турфирмы, советуем первым')).toBeInTheDocument();
    expect(card.getByLabelText('Рейтинг гостей 8.6 из 10')).toBeInTheDocument();
    expect(card.getByText('Отель у моря, рядом рынок.')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Фото отеля Ttc Lotus' })).toBeInTheDocument();
    expect(screen.getAllByRole('article').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Ttc Lotus',
      'Sea Star',
    ]);
    // A card of no stored facts has no place for them.
    const star = within(screen.getByRole('article', { name: 'Sea Star' }));
    expect(star.queryByRole('button', { name: /Фото отеля/ })).toBeNull();
    expect(star.queryByText(/Рейтинг/)).toBeNull();

    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    const table = within(card.getByRole('table', { name: 'Варианты отеля Ttc Lotus' }));
    const rows = table.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Kompas')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Чартер')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('VN: Фукуок из Бишкека (BLOCK)')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(formatDay(CHECK_IN))).toBeInTheDocument();
    expect(within(rows[0]!).getByText('7 нч')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Superior / 2 взр')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('рейсы: мало / под запрос')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Crystal Bay')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Регулярный рейс')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('2 100 USD')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Скрыть варианты: Ttc Lotus' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('sums up the suppliers: the best of each, «туров нет» and «не ответил» with why', async () => {
    const api = signedIn();
    const suppliers = [
      status('kompas', { outcome: 'partial', narrowed: true }),
      status('crystalbay', { outcome: 'failed', offers: 0, error: 'timeout' }),
      status('voyager', {
        name: 'Voyager',
        outcome: 'not_searched',
        offers: 0,
        requests: 0,
        skipReason: 'no_route',
      }),
    ];
    answers(
      api,
      {
        ...PANEL,
        partial: true,
        suppliers,
        offers: PANEL.offers.filter((one) => one.supplier === 'kompas'),
      },
      { ...RESULTS, partial: true, cached: true, suppliers },
    );
    const { user } = renderApp('/search');
    await searchVietnam(user);

    const summary = summaryBlock();
    expect(
      summary.getByRole('button', { name: /^Открыть самый дешёвый тур Kompas/ }),
    ).toHaveTextContent('от 1 909 USD');
    expect(summary.getByText('предложений: 1')).toBeInTheDocument();
    expect(
      summary.getByText('ответил не полностью: диапазон слишком широкий, искали в его части'),
    ).toBeInTheDocument();
    expect(summary.getByText('не продаёт это направление из этого города')).toBeInTheDocument();
    expect(summary.getByText('не успел ответить')).toBeInTheDocument();
    expect(
      screen.getByText('Результат может быть неполным: не все поставщики ответили полностью.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `Тот же запрос недавно уже искали: показан результат от ${formatDateTime(SEARCHED_AT)}.`,
      ),
    ).toBeInTheDocument();
    // The list of the others is shown all the same.
    expect(screen.getByRole('article', { name: 'Ttc Lotus' })).toBeInTheDocument();
  });

  it('says that a supplier was busy with our own requests, apart from not answering', async () => {
    const api = signedIn();
    const suppliers = [
      status('kompas'),
      status('crystalbay', { outcome: 'failed', offers: 0, error: 'timeout', busy: true }),
    ];
    answers(api, { ...PANEL, suppliers }, { ...RESULTS, suppliers });
    const { user } = renderApp('/search');
    await searchVietnam(user);

    expect(summaryBlock().getByText('занято нашими запросами')).toBeInTheDocument();
    expect(summaryBlock().queryByText('не успел ответить')).toBeNull();
  });

  it('hides the variants of a supplier unticked, without a new search', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    await searchVietnam(user);

    await user.click(summaryBlock().getByRole('checkbox', { name: 'Crystal Bay' }));

    expect(screen.queryByRole('article', { name: 'Sea Star' })).toBeNull();
    const card = within(screen.getByRole('article', { name: 'Ttc Lotus' }));
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
    expect(card.queryByText('2 100 USD')).toBeNull();
    expect(summaryBlock().getByRole('checkbox', { name: 'все' })).not.toBeChecked();
    expect(requests(api, 'POST /api/search')).toHaveLength(1);
    expect(requests(api, `GET /api/searches/${SEARCH_ID}/panel`)).toHaveLength(1);

    await user.click(summaryBlock().getByRole('checkbox', { name: 'все' }));
    expect(screen.getByRole('article', { name: 'Sea Star' })).toBeInTheDocument();
  });

  it('lets no room only through «BB и лучше» of the list, and filters places and charters', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    await searchVietnam(user);
    const filters = within(screen.getByRole('group', { name: 'Фильтры списка' }));

    await user.selectOptions(filters.getByRole('combobox', { name: 'Питание' }), 'breakfast');
    expect(screen.queryByRole('article', { name: 'Sea Star' })).toBeNull();

    await user.selectOptions(filters.getByRole('combobox', { name: 'Питание' }), '');
    await user.click(filters.getByRole('checkbox', { name: 'Только чартер' }));
    expect(screen.getByRole('article', { name: 'Sea Star' })).toBeInTheDocument();
    await user.click(filters.getByRole('checkbox', { name: /^Только с местами/ }));
    expect(await screen.findByText('Под фильтры ничего не подходит.')).toBeInTheDocument();
    // The suppliers have offers, all hidden by the filters: not «ничего не нашёл».
    expect(summaryBlock().getAllByText('нет вариантов по фильтрам списка').length).toBeGreaterThan(
      0,
    );
    expect(summaryBlock().queryByText('ничего не нашёл')).toBeNull();
    expect(requests(api, 'POST /api/search')).toHaveLength(1);
  });

  it('orders by stars, groups by resort, and shows the prices in som', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    await searchVietnam(user);
    const toolbar = within(screen.getByRole('toolbar', { name: 'Предложения' }));

    await user.click(toolbar.getByRole('switch', { name: 'Сгруппировать по курортам' }));
    expect(screen.getByRole('region', { name: 'Дуонг Донг' })).toBeInTheDocument();
    await user.click(toolbar.getByText('Сомы'));
    expect(
      within(screen.getByRole('article', { name: 'Ttc Lotus' })).getByText('167 038 сом'),
    ).toBeInTheDocument();
    await user.click(toolbar.getByRole('button', { name: 'Развернуть все' }));
    expect(screen.getAllByRole('table')).toHaveLength(2);
    expect(toolbar.getByRole('button', { name: 'Свернуть все' })).toBeInTheDocument();
  });

  it('shows the total with a required extra the supplier told, the extra apart', async () => {
    const api = signedIn();
    answers(api);
    api.on('POST', `/searches/${SEARCH_ID}/charges`, {
      status: 200,
      body: {
        charges: {
          [LOTUS_KOMPAS.id]: {
            status: 'found',
            complete: true,
            total: 2109,
            currency: 'USD',
            required: [{ name: 'GALA DINNER', date: '2026-12-31', amount: 200, currency: 'USD' }],
            otherCurrency: [],
          },
        },
      },
    });
    const { user } = renderApp('/search');
    await searchVietnam(user);

    // 1 909 + 200: now dearer than Crystal Bay's 2 100, the best of the card.
    const card = within(screen.getByRole('article', { name: 'Ttc Lotus' }));
    expect(await card.findByText('2 100 USD')).toBeInTheDocument();
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
    expect(card.getByText('2 109 USD')).toBeInTheDocument();
    expect(card.getByText('в т.ч. доплата 200 USD')).toBeInTheDocument();
    expect(requests(api, `POST /api/searches/${SEARCH_ID}/charges`)[0]?.body).toEqual({
      offerIds: [LOTUS_KOMPAS.id, STAR.id],
    });
  });

  it('shows who has answered while the search runs, and keeps the search button off', async () => {
    const api = signedIn();
    let answer: (response: { status: number; body: unknown }) => void = () => undefined;
    api.on(
      'POST',
      '/search',
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    api.on('GET', `/searches/${SEARCH_ID}/panel`, { status: 200, body: PANEL });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    const progressId = () =>
      (requests(api, 'POST /api/search')[0]?.body as { progressId: string }).progressId;

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    api.on('GET', `/search/progress/${progressId()}`, {
      status: 200,
      body: { suppliers: [status('crystalbay', { offers: 89 })] },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Найти туры' })).toBeDisabled();
    });
    expect(screen.getByText('Ищем у поставщиков…')).toBeInTheDocument();
    expect(await screen.findByText('Crystal Bay: предложений: 89')).toBeInTheDocument();
    expect(screen.getByText('Ждём: Kompas')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '{Enter}');
    expect(requests(api, 'POST /api/search')).toHaveLength(1);

    answer({ status: 200, body: RESULTS });

    expect(await screen.findByRole('article', { name: 'Ttc Lotus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Найти туры' })).toBeEnabled();
  });

  it('checks the form before asking the server', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');
    await screen.findByRole('combobox', { name: /^Город вылета/ });
    await user.clear(screen.getByRole('textbox', { name: 'Ночей от' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей от' }), '12');
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), 'много');

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByText('Выберите город вылета')).toBeInTheDocument();
    expect(screen.getByText('Выберите страну')).toBeInTheDocument();
    expect(screen.getByText('Ночей от 1 до 30, «от» не больше «до»')).toBeInTheDocument();
    expect(screen.getByText('Бюджет — число больше нуля')).toBeInTheDocument();
    expect(requests(api, 'POST /api/search')).toHaveLength(0);
  });

  it('says that the first date has passed when the server says so', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 400,
      body: {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Validation failed',
        issues: [{ path: ['checkIn', 'from'], code: 'too_small', message: 'passed' }],
      },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByText('Первая дата вылета уже прошла')).toBeInTheDocument();
    expect(requests(api, 'POST /api/search')).toHaveLength(1);
  });

  it('says when nothing was found', async () => {
    const api = signedIn();
    answers(api, { ...PANEL, hotels: [], offers: [] }, { ...RESULTS, total: 0, offers: [] });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(
      await screen.findByText('Ничего не найдено. Попробуйте другие даты, ночи или условия.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Найти больше туров' })).toBeNull();
  });

  it('tells the page of the results did not load, with a retry', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('GET', `/searches/${SEARCH_ID}/panel`, {
      status: 404,
      body: { statusCode: 404, code: 'SEARCH_NOT_FOUND', message: 'Search not found' },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Поиск не найден: результаты хранятся 30 дней. Повторите поиск.',
    );
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });

  it('shows the names that would work in place of one nobody knows', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 200,
      body: { kind: 'unknown', field: 'resorts', values: ['Сиде'], options: ['Фукуок'] },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByText('Таких курортов в этой стране нет: Сиде.')).toBeInTheDocument();
    expect(screen.getByText('Есть: Фукуок')).toBeInTheDocument();
  });

  it('says that nothing can be searched while the catalogs are empty', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    api.on('GET', '/search/options', {
      status: 200,
      body: { ...NO_LISTS, unavailable: 'no_catalog' },
    });
    renderApp('/search');

    expect(
      await screen.findByText(
        'Каталоги поставщиков ещё не загружены: поиск заработает после первого обновления каталога.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Найти туры' })).toBeDisabled();
  });

  it('names the hotels of the form found by words of the name', async () => {
    const api = signedIn();
    answers(api);
    const at = [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '77' }];
    api.on('GET', '/search/hotels', {
      status: 200,
      body: {
        hotels: [{ key: KOMPAS_LOTUS, name: 'Ttc Lotus', stars: '4*', resort: 'Фукуок', at }],
      },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.type(screen.getByRole('combobox', { name: 'Отели' }), 'lot');
    await user.click(await screen.findByRole('option', { name: 'Ttc Lotus, 4*, Фукуок' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    await screen.findByRole('article', { name: 'Ttc Lotus' });
    expect(requests(api, 'GET /api/search/hotels')[0]?.search).toBe(
      `?country=${encodeURIComponent('Вьетнам')}&q=lot`,
    );
    expect(requests(api, 'POST /api/search')[0]?.body).toMatchObject({
      hotels: [{ key: KOMPAS_LOTUS, name: 'Ttc Lotus', at }],
    });
  });

  it('finds every variant of one hotel under its card', async () => {
    const api = signedIn();
    answers(api);
    const extra = panelOffer(offer(9, { price: 1800, priceKgs: 1800 * 87.5, room: 'Bungalow' }));
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: { ...PANEL, searchId: MORE_ID, offers: [...PANEL.offers.slice(0, 2), extra] },
    });
    const { user } = renderApp('/search');
    const card = within(await searchVietnam(user));
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await user.click(card.getByRole('button', { name: 'Найти больше туров' }));

    expect(await card.findByText('Bungalow / 2 взр')).toBeInTheDocument();
    expect(card.getAllByText('1 800 USD').length).toBeGreaterThan(0);
    expect(requests(api, `POST /api/searches/${SEARCH_ID}/hotel-more`)[0]?.body).toEqual({
      hotelKey: KOMPAS_LOTUS,
    });
  });

  it('asks the extras of the variants found under a hotel of the search that found them', async () => {
    const api = signedIn();
    answers(api);
    const extra = panelOffer(offer(9, { price: 1800, priceKgs: 1800 * 87.5, room: 'Bungalow' }));
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, {
      status: 200,
      body: { ...PANEL, searchId: MORE_ID, offers: [...PANEL.offers.slice(0, 2), extra] },
    });
    api.on('POST', `/searches/${MORE_ID}/charges`, { status: 200, body: { charges: {} } });
    const { user } = renderApp('/search');
    const card = within(await searchVietnam(user));
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await user.click(card.getByRole('button', { name: 'Найти больше туров' }));

    await card.findByText('Bungalow / 2 взр');
    await vi.waitFor(() =>
      expect(requests(api, `POST /api/searches/${MORE_ID}/charges`)).toHaveLength(1),
    );
    expect(
      (requests(api, `POST /api/searches/${MORE_ID}/charges`)[0]?.body as { offerIds: string[] })
        .offerIds,
    ).toContain(extra.id);
  });

  it('keeps the meal and the suppliers of the form in «Найти больше туров» under a hotel', async () => {
    const api = signedIn();
    answers(api);
    api.on('POST', `/searches/${SEARCH_ID}/hotel-more`, { status: 200, body: PANEL });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Питание' }), 'breakfast');
    await user.click(screen.getByRole('checkbox', { name: 'Crystal Bay' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    const card = within(await screen.findByRole('article', { name: 'Ttc Lotus' }));
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    await user.click(card.getByRole('button', { name: 'Найти больше туров' }));

    await vi.waitFor(() =>
      expect(requests(api, `POST /api/searches/${SEARCH_ID}/hotel-more`)).toHaveLength(1),
    );
    expect(requests(api, `POST /api/searches/${SEARCH_ID}/hotel-more`)[0]?.body).toEqual({
      hotelKey: KOMPAS_LOTUS,
      mealFrom: 'breakfast',
      suppliers: ['kompas'],
    });
  });

  it('does not let the last supplier of the form be unticked', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('checkbox', { name: 'Crystal Bay' }));
    await user.click(screen.getByRole('checkbox', { name: 'Kompas' }));

    expect(screen.getByRole('checkbox', { name: 'Kompas' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Crystal Bay' })).not.toBeChecked();
  });

  it('asks the later pages for «Найти больше туров» at the bottom, the same request again', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    await searchVietnam(user);
    const deeper = { ...RESULTS, searchId: MORE_ID };
    api.on('POST', '/search', { status: 200, body: deeper });
    api.on('GET', `/searches/${MORE_ID}/panel`, {
      status: 200,
      body: { ...PANEL, searchId: MORE_ID, hotels: [PANEL.hotels[0]!], offers: [PANEL.offers[0]!] },
    });
    api.on('POST', `/searches/${MORE_ID}/charges`, { status: 200, body: { charges: {} } });

    await user.click(screen.getAllByRole('button', { name: 'Найти больше туров' }).at(-1)!);

    expect(
      await screen.findByText('Прочитаны следующие страницы поставщиков.'),
    ).toBeInTheDocument();
    const [first, second] = requests(api, 'POST /api/search').map(
      (call) => call.body as { progressId: string },
    );
    const { progressId: _first, ...asked } = first!;
    const { progressId, ...again } = second!;
    expect(again).toEqual({ ...asked, more: true });
    expect(progressId).not.toBe(_first);
    await waitFor(() => {
      expect(screen.queryByRole('article', { name: 'Sea Star' })).toBeNull();
    });
  });

  it.each<[string, Partial<RecheckResponse>, string]>([
    [
      'the same price',
      { status: 'same', newPrice: 1909, newCurrency: 'USD' },
      'Цена та же: 1 909 USD',
    ],
    [
      'a new price',
      { status: 'changed', newPrice: 2000, newCurrency: 'USD', newPriceKgs: 175000, kgsRate: 87.5 },
      'Цена изменилась: 2 000 USD (≈ 175 000 сом)',
    ],
    ['that the offer is gone', { status: 'unavailable' }, 'Предложение больше недоступно'],
    [
      'that the supplier did not answer',
      { status: 'unconfirmed', error: 'timeout' },
      'Не удалось проверить (поставщик: не успел ответить)',
    ],
  ])('rechecks the price of a tour in its window and shows %s', async (_name, result, text) => {
    const api = signedIn();
    answers(api);
    api.on('GET', `/offers/${LOTUS_KOMPAS.id}`, {
      status: 200,
      body: {
        ...LOTUS_KOMPAS,
        supplierName: 'Kompas',
        foundAt: SEARCHED_AT,
        checkOut: null,
        hotelNights: null,
        tour: 'VN: Фукуок из Бишкека (BLOCK)',
        programType: null,
        placement: null,
        specialOffer: null,
        specialOfferUntil: null,
        earlyBooking: false,
        flight: null,
        packageItems: [],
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
      },
    });
    api.on('POST', `/offers/${LOTUS_KOMPAS.id}/recheck`, {
      status: 200,
      body: {
        offerId: LOTUS_KOMPAS.id,
        status: 'same',
        price: LOTUS_KOMPAS.price,
        currency: LOTUS_KOMPAS.currency,
        newPrice: null,
        newCurrency: null,
        newPriceKgs: null,
        kgsRate: null,
        error: null,
        checkedAt: CHECKED_AT,
        ...result,
      },
    });
    const { user } = renderApp('/search');
    await searchVietnam(user);

    await user.click(
      summaryBlock().getByRole('button', { name: /^Открыть самый дешёвый тур Kompas/ }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
    expect(await dialog.findByText('Вьетнам, из Бишкек')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Перепроверить цену' }));

    expect(await dialog.findByText(text)).toBeInTheDocument();
    expect(requests(api, `POST /api/offers/${LOTUS_KOMPAS.id}/recheck`)).toHaveLength(1);
  });

  it('keeps the form usable when the search fails', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Найти туры' })).toBeEnabled();
    });
  });

  describe('«Создать заявку» in the window of a tour', () => {
    const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7aa1';
    const details = {
      ...LOTUS_KOMPAS,
      supplierName: 'Kompas',
      foundAt: SEARCHED_AT,
      checkOut: null,
      hotelNights: null,
      tour: 'VN: Фукуок из Бишкека (BLOCK)',
      programType: null,
      placement: null,
      specialOffer: null,
      specialOfferUntil: null,
      earlyBooking: false,
      flight: null,
      packageItems: [],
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
    };
    const found = {
      customer: customer(),
      instagram: null,
      source: null,
      tags: [],
      lastContactAt: AT,
      openDeal: null,
      archivedAt: null,
      createdAt: AT,
    };

    function prepared(charged = false) {
      const api = signedIn();
      answers(api);
      api.on('GET', `/offers/${LOTUS_KOMPAS.id}`, { status: 200, body: details });
      api.on('POST', '/leads', { status: 201, body: { id: LEAD, dealId: LEAD } });
      api.on('GET', '/customers', {
        status: 200,
        body: { customers: [found], nextBefore: null },
      });
      if (charged) {
        api.on('POST', `/searches/${SEARCH_ID}/charges`, {
          status: 200,
          body: {
            charges: {
              [LOTUS_KOMPAS.id]: {
                status: 'found',
                complete: true,
                total: 2109,
                currency: 'USD',
                required: [
                  { name: 'GALA DINNER', date: '2026-12-31', amount: 200, currency: 'USD' },
                ],
                otherCurrency: [],
              },
            },
          },
        });
      }
      return api;
    }
    async function openWindow(user: ReturnType<typeof renderApp>['user']) {
      await user.click(
        summaryBlock().getByRole('button', { name: /^Открыть самый дешёвый тур Kompas/ }),
      );
      const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
      await dialog.findByText('Вьетнам, из Бишкек');
      return dialog;
    }
    const leadCalls = (api: FetchMock) => requests(api, 'POST /api/leads');

    it('creates a lead by hand of the tour for a customer found in the window, and links it', async () => {
      const api = prepared(true);
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const tour = await openWindow(user);
      // The total with the required extra, as the window shows it.
      expect(await tour.findByText('2 109 USD')).toBeInTheDocument();

      await user.click(tour.getByRole('button', { name: 'Создать заявку' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Заявка по этому туру' }));
      await user.type(dialog.getByRole('textbox', { name: /Клиент/ }), 'Айг');
      await user.click(
        within(await dialog.findByRole('list', { name: 'Найденные клиенты' })).getByText('Айгуль'),
      );
      await user.click(dialog.getByRole('button', { name: 'Создать заявку' }));

      await waitFor(() => expect(leadCalls(api)).toHaveLength(1));
      expect(leadCalls(api)[0]?.body).toEqual({
        customerId: CUSTOMER,
        hotel: 'Ttc Lotus',
        resort: 'Фукуок',
        checkIn: CHECK_IN,
        nights: 7,
        adults: 2,
        amount: 2109,
        currency: 'USD',
        tour: 'Superior, BB, VN: Фукуок из Бишкека (BLOCK), Kompas',
      });
      expect(await dialog.findByRole('link', { name: 'Открыть заявку' })).toHaveAttribute(
        'href',
        `/leads/${LEAD}`,
      );
    });

    it('says the extras are not known when the supplier did not tell, and takes the tour price', async () => {
      const api = prepared();
      api.on('GET', `/offers/${LOTUS_KOMPAS.id}/contents`, { status: 502, text: 'no' });
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const tour = await openWindow(user);
      await user.click(tour.getByRole('button', { name: 'Создать заявку' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Заявка по этому туру' }));
      await user.type(dialog.getByRole('textbox', { name: /Клиент/ }), 'Айг');
      await user.click(
        within(await dialog.findByRole('list', { name: 'Найденные клиенты' })).getByText('Айгуль'),
      );
      expect(await dialog.findByText(/доплаты не известны/)).toBeInTheDocument();
      await user.click(dialog.getByRole('button', { name: 'Создать заявку' }));

      await waitFor(() => expect(leadCalls(api)).toHaveLength(1));
      expect(leadCalls(api)[0]?.body).toMatchObject({
        amount: 1909,
        currency: 'USD',
        note: 'Обязательные доплаты не известны: в заявке цена самого тура.',
      });
    });

    it('is for the customer of the page when it opens from their card: named, linked, taken off', async () => {
      const api = prepared();
      withCustomer(api, customerCard());
      const { user } = renderApp(`/search?customer=${CUSTOMER}`);

      const banner = await screen.findByRole('region', { name: 'Подбор для клиента' });
      expect(within(banner).getByRole('link', { name: 'Айгуль' })).toHaveAttribute(
        'href',
        `/customers/${CUSTOMER}`,
      );
      await searchVietnam(user);
      const tour = await openWindow(user);
      await user.click(tour.getByRole('button', { name: 'Создать заявку' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Заявка по этому туру' }));
      // No choosing: the customer is the page's.
      expect(dialog.queryByRole('textbox', { name: /Клиент/ })).toBeNull();
      expect(dialog.getByText('Айгуль')).toBeInTheDocument();
      await user.click(dialog.getByRole('button', { name: 'Создать заявку' }));

      await waitFor(() => expect(leadCalls(api)).toHaveLength(1));
      expect(leadCalls(api)[0]?.body).toMatchObject({ customerId: CUSTOMER, hotel: 'Ttc Lotus' });
    });

    it('lets the page forget the customer: the window asks for one again', async () => {
      const api = prepared();
      withCustomer(api, customerCard());
      const { user } = renderApp(`/search?customer=${CUSTOMER}`);
      const banner = await screen.findByRole('region', { name: 'Подбор для клиента' });
      await user.click(within(banner).getByRole('button', { name: 'Убрать клиента' }));
      expect(screen.queryByRole('region', { name: 'Подбор для клиента' })).toBeNull();

      await searchVietnam(user);
      const tour = await openWindow(user);
      await user.click(tour.getByRole('button', { name: 'Создать заявку' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Заявка по этому туру' }));
      expect(dialog.getByRole('textbox', { name: /Клиент/ })).toBeInTheDocument();
    });
  });
});
