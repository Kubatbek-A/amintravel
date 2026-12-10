import {
  DEPARTURE_SEATS,
  type OfferSummary,
  type PanelHotel,
  type PanelHotelListItem,
  type PanelOffer,
  type RecheckResponse,
  SEARCH_PANEL_HOTELS_MAX,
  type SearchOptionsResponse,
  type SearchPanelResponse,
  type SearchResults,
  type SearchSupplierStatus,
} from '@amin/contracts';
import { focusManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime, formatDay } from '../format.js';
import { OPENED_MONTHS_MAX, firstMonths, nextMonth, shortPrice } from '../search/departure-days.js';
import { bishkekDate, formDayText, plusDays } from '../search/search-form-values.js';
import { priceText } from '../search/search-text.js';
import { daysText } from '../search/search-words.js';
import { type FetchMock, type MockResponse, mockFetch } from '../test/fetch-mock.js';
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
  placement: null,
  childBed: null,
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
  api.on('GET', '/search/hotel-list', { status: 200, body: { hotels: [], truncated: false } });
  // The prices of the days of the calendar (stage 10, part 77): no tour, unless a test says.
  api.on('GET', '/search/departure-prices', (_init, url) => ({
    status: 200,
    body: { month: url.searchParams.get('month'), days: [], suppliers: [] },
  }));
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

/** Unfolds «Ещё параметры» of the form: the suppliers (stage 10, part 58). */
async function openMore(user: ReturnType<typeof renderApp>['user']) {
  await user.click(screen.getByRole('button', { name: /^Ещё параметры/ }));
}

const summaryBlock = () => within(screen.getByRole('region', { name: 'Поставщики' }));

/**
 * Today fixed at 3 December 2026 in Bishkek (stage 10, part 91: the days before today cannot be
 * picked) — the days of the calendar these tests name, the 10th to the 24th of the month of «Вылет
 * по», are ahead whatever day the tests run on. Only `Date`: the timers run as they do.
 */
function onDecemberThird() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T06:00:00Z'));
}

describe('the «Поиск туров» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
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
    // The suppliers: a rare field, under «Ещё параметры».
    expect(screen.queryByRole('checkbox', { name: 'Kompas' })).toBeNull();
    await openMore(user);
    expect(await screen.findByRole('checkbox', { name: 'Kompas' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Crystal Bay' })).toBeChecked();
    expect(requests(api, 'GET /api/search/options').map((call) => call.search)).toContain(
      `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`,
    );
  });

  // The days of the calendar of the dates (stage 10, part 74 — the owner, 2026-12-08: «если на эти
  // даты нету вылетов то обычным цветом а если есть то зеленым»; part 75 — by the seats of the
  // flight for the party), the price of the tours for the conditions of the form under the number
  // (part 77), coloured by the seats alone, as Kompas colours its calendar (part 81 — the owner,
  // 2026-12-09: «почему отличается от компаса? … сделай как у них»).
  it('asks the days with departures and the prices of this month for the conditions of the form, colours the days by the seats, the price under the number when known', async () => {
    onDecemberThird();
    const api = signedIn();
    // The month the calendar of «Вылет по» opens on: that of its date.
    const month = bishkekDate(7).slice(0, 7);
    const [year, monthNumber] = month.split('-');
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [`${month}-10`, `${month}-12`, `${month}-14`, `${month}-20`, `${month}-24`],
        days: [
          { date: `${month}-10`, seats: 'seats' },
          { date: `${month}-12`, seats: 'few' },
          { date: `${month}-14`, seats: 'none' },
          { date: `${month}-20`, seats: 'unknown' },
          { date: `${month}-24`, seats: 'seats' },
        ],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: true },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
        ],
      },
    });
    api.on('GET', '/search/departure-prices', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('month') === month
          ? {
              month,
              days: [
                {
                  date: `${month}-10`,
                  price: 1250,
                  currency: 'USD',
                  priceKgs: 109_375,
                  nights: 7,
                  supplier: 'kompas',
                },
                {
                  date: `${month}-12`,
                  price: 980.5,
                  currency: 'USD',
                  priceKgs: null,
                  nights: 9,
                  supplier: 'crystalbay',
                },
                // A day the seats do not tell: a tour all the same.
                {
                  date: `${month}-22`,
                  price: 98_400,
                  currency: 'KGS',
                  priceKgs: 98_400,
                  nights: 7,
                  supplier: 'kompas',
                },
              ],
              suppliers: [
                { supplier: 'kompas', name: 'Kompas', ok: true },
                { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
              ],
            }
          : { month: url.searchParams.get('month'), days: [], suppliers: [] },
    }));
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    // Not before the country is chosen.
    expect(requests(api, 'GET /api/search/departure-dates')).toHaveLength(0);
    expect(requests(api, 'GET /api/search/departure-prices')).toHaveLength(0);
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));

    // The legend under the dates: the seats the days have, the best first, and who did not answer
    // (Crystal Bay, the prices).
    const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
    await waitFor(() =>
      expect(
        within(legend)
          .getAllByText(/./)
          .map((line) => line.textContent),
      ).toEqual([
        'есть места',
        'мало мест',
        'есть вылеты, места неизвестны',
        'мест нет',
        '· не ответил: Crystal Bay',
      ]),
    );
    const vietnam = `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`;
    expect(requests(api, 'GET /api/search/departure-dates').map((call) => call.search)).toEqual([
      `${vietnam}&adults=2&children=0`,
    ]);
    // This month, and the next when this one ends in less than ten days — no other until the
    // calendar is opened on it; for two adults and 7 to 10 nights, as the form says.
    const prices = () =>
      requests(api, 'GET /api/search/departure-prices').map((call) => call.search);
    expect(prices()).toEqual(
      firstMonths(bishkekDate(0)).map(
        (one) => `${vietnam}&month=${one}&adults=2&nightsFrom=7&nightsTo=10`,
      ),
    );

    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    expect(to).toHaveValue(formDayText(bishkekDate(7)));
    await user.click(to);
    await screen.findAllByRole('button', { name: /, есть места, туры от / });
    const daysOf = (words: string) =>
      screen.queryAllByRole('button', { name: new RegExp(`, ${words}`) });
    const ten = daysOf('есть места, туры от')[0]!;
    expect(ten).toHaveAttribute('data-day', 'seats');
    expect(ten).toHaveAttribute('title', `есть места, туры от ${priceText(1250, 'USD')}, Kompas`);
    expect(ten.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(1250, 'USD'));
    const twelve = daysOf('мало мест, туры от')[0]!;
    expect(twelve).toHaveAttribute('data-day', 'few');
    expect(twelve).toHaveAttribute(
      'title',
      `мало мест, туры от ${priceText(980.5, 'USD')}, Crystal Bay`,
    );
    expect(twelve.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(980.5, 'USD'));
    // A tour of a day the seats do not tell: its price, no colour.
    const twentySecond = daysOf('есть туры от')[0]!;
    expect(twentySecond).not.toHaveAttribute('data-day');
    expect(twentySecond.querySelector('[data-day-price]')?.textContent).toBe(
      shortPrice(98_400, 'KGS'),
    );
    // Without a price a day is coloured by its seats all the same, nothing under the number.
    const unpriced = (words: string) =>
      daysOf(`${words}$`).map((day) => [day.getAttribute('data-day'), day.textContent]);
    expect(unpriced('мест нет')).toEqual([['none', '14']]);
    expect(unpriced('есть вылеты, места неизвестны')).toEqual([['unknown', '20']]);
    expect(unpriced('есть места')).toEqual([['seats', '24']]);
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(3);
    // A day with a tour chosen: it stays lit, now the chosen one.
    await user.click(ten);
    expect(to).toHaveValue(`10.${monthNumber}.${year}`);
    await user.click(to);
    const chosen = (await screen.findAllByRole('button', { name: /, есть места, туры от / }))[0]!;
    expect(chosen).toHaveAttribute('data-selected');
    expect(chosen).toHaveAttribute('data-day', 'seats');
    // A day without departures or a tour is chosen all the same: a supplier's data may lack a day.
    const plain = await screen.findByRole('button', { name: new RegExp(`^15 \\S+ ${year}$`) });
    expect(plain).not.toHaveAttribute('data-day');
    await user.click(plain);
    expect(to).toHaveValue(`15.${monthNumber}.${year}`);

    // Two months on: the prices of a month are asked when the calendar is turned to it.
    const later = nextMonth(nextMonth(month));
    await user.click(to);
    await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    await waitFor(() =>
      expect(prices()).toContain(`${vietnam}&month=${later}&adults=2&nightsFrom=7&nightsTo=10`),
    );
    expect(prices().filter((search) => search.includes(`month=${later}&`))).toHaveLength(1);

    // Other nights and a child of six: every month asked is asked again once they settle; the
    // child counts once its age is chosen. Two months side by side (part 91): the last two shown.
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Детей' }), '1');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Возраст ребёнка 1' }), '6');
    await waitFor(() =>
      expect(prices().at(-1)).toBe(
        `${vietnam}&month=${nextMonth(later)}&adults=2&ages=6&nightsFrom=7&nightsTo=9`,
      ),
    );
    expect(prices()).toContain(`${vietnam}&month=${later}&adults=2&ages=6&nightsFrom=7&nightsTo=9`);
    expect(prices()).toContain(`${vietnam}&month=${month}&adults=2&ages=6&nightsFrom=7&nightsTo=9`);
    // The days of the party with the child asked too (part 75).
    expect(requests(api, 'GET /api/search/departure-dates').at(-1)?.search).toBe(
      `${vietnam}&adults=2&children=1`,
    );
  });

  // Stage 10, part 91 — the owner, 2026-12-10: «Добавь норм контроль датами, календарями в поиске
  // туров а то сейчас неудобно».
  describe('the period of departure in one calendar', () => {
    const calendar = () => document.querySelector<HTMLElement>('[data-dates-dropdown]');
    const day = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });

    it('sets «с», then «по», lights the days between, and closes; no day before today', async () => {
      onDecemberThird();
      signedIn();
      const { user } = renderApp('/search');
      const from = await screen.findByRole('textbox', { name: 'Вылет с' });
      const to = screen.getByRole('textbox', { name: 'Вылет по' });
      expect(from).toHaveValue('04.12.2026');
      expect(to).toHaveValue('10.12.2026');

      await user.click(from);
      await screen.findByRole('group', { name: 'Быстрый выбор периода' });
      // Two months side by side; the days before today cannot be picked, today can.
      expect(day('2 декабря 2026')).toBeDisabled();
      expect(day('3 декабря 2026')).toBeEnabled();
      expect(day('15 января 2027')).toBeEnabled();
      // The period of the form lit.
      expect(day('4 декабря 2026')).toHaveAttribute('data-selected');
      expect(day('7 декабря 2026')).toHaveAttribute('data-in-range');
      expect(day('10 декабря 2026')).toHaveAttribute('data-last-in-range');
      expect(screen.getByText(/^Выберите день «с», затем день «по»/)).toBeInTheDocument();

      // «с»: «по» kept, it still fits; the calendar stays for «по», with its limit.
      await user.click(day('8 декабря 2026'));
      expect(from).toHaveValue('08.12.2026');
      expect(to).toHaveValue('10.12.2026');
      expect(calendar()).not.toBeNull();
      expect(
        screen.getByText(
          'Теперь «по»: с 08.12.2026 до 07.01.2027 — не больше 31 дней подряд. День раньше «с» начнёт период заново.',
        ),
      ).toBeInTheDocument();
      expect(day('7 января 2027')).toBeEnabled();
      expect(day('8 января 2027')).toBeDisabled();

      // «по»: the period is picked, the calendar closes.
      await user.click(day('20 декабря 2026'));
      expect(to).toHaveValue('20.12.2026');
      await waitFor(() => expect(calendar()).toBeNull());

      // From «по», a day before «с» starts the period again: one day, «по» next.
      await user.click(to);
      await user.click(await screen.findByRole('button', { name: /^5 декабря 2026/ }));
      expect(from).toHaveValue('05.12.2026');
      expect(to).toHaveValue('05.12.2026');
      expect(calendar()).not.toBeNull();
      await user.click(day('6 декабря 2026'));
      expect(to).toHaveValue('06.12.2026');
      await waitFor(() => expect(calendar()).toBeNull());
    });

    it('picks a period of one click, clears the dates, and closes by «Готово» or Escape', async () => {
      onDecemberThird();
      signedIn();
      const { user } = renderApp('/search');
      const from = await screen.findByRole('textbox', { name: 'Вылет с' });
      const to = screen.getByRole('textbox', { name: 'Вылет по' });

      await user.click(to);
      await user.click(await screen.findByRole('button', { name: '±3 дня от 04.12' }));
      // Not before today.
      expect(from).toHaveValue('03.12.2026');
      expect(to).toHaveValue('07.12.2026');
      await waitFor(() => expect(calendar()).toBeNull());

      await user.click(from);
      await user.click(await screen.findByRole('button', { name: 'Эта неделя' }));
      expect([from, to].map((field) => (field as HTMLInputElement).value)).toEqual([
        '03.12.2026',
        '06.12.2026',
      ]);
      await user.click(from);
      await user.click(await screen.findByRole('button', { name: 'До конца месяца' }));
      expect((to as HTMLInputElement).value).toBe('31.12.2026');
      await user.click(from);
      await user.click(await screen.findByRole('button', { name: 'Весь январь' }));
      expect([from, to].map((field) => (field as HTMLInputElement).value)).toEqual([
        '01.01.2027',
        '31.01.2027',
      ]);

      await user.click(from);
      await user.click(await screen.findByRole('button', { name: 'Очистить даты' }));
      expect(from).toHaveValue('');
      expect(to).toHaveValue('');
      expect(calendar()).not.toBeNull();
      await user.click(screen.getByRole('button', { name: 'Готово' }));
      await waitFor(() => expect(calendar()).toBeNull());
      // Cleared, the form says so at the fields and sends nothing.
      await user.click(screen.getByRole('button', { name: 'Найти туры' }));
      expect(
        await screen.findByText('Укажите первую дату вылета — например, 10.12.2026'),
      ).toBeInTheDocument();
      expect(from).toHaveAttribute('aria-invalid', 'true');
      expect(to).toHaveAttribute('aria-invalid', 'true');

      await user.click(from);
      await screen.findByRole('group', { name: 'Быстрый выбор периода' });
      await user.keyboard('{Escape}');
      await waitFor(() => expect(calendar()).toBeNull());
    });

    it('is worked from the keyboard: ↓ to the days, the arrows, Enter, the focus back at the field', async () => {
      onDecemberThird();
      signedIn();
      const { user } = renderApp('/search');
      const from = await screen.findByRole('textbox', { name: 'Вылет с' });
      const to = screen.getByRole('textbox', { name: 'Вылет по' });
      // Tabbing through the form opens nothing.
      await user.click(screen.getByRole('textbox', { name: 'Ночей от' }));
      await user.tab({ shift: true });
      await user.tab({ shift: true });
      expect(from).toHaveFocus();
      expect(calendar()).toBeNull();

      await user.keyboard('{ArrowDown}');
      await waitFor(() => expect(day('4 декабря 2026')).toHaveFocus());
      await user.keyboard('{ArrowRight}{Enter}');
      expect(from).toHaveValue('05.12.2026');
      await user.keyboard('{ArrowDown}{Enter}');
      expect(to).toHaveValue('12.12.2026');
      await waitFor(() => expect(calendar()).toBeNull());
      expect(to).toHaveFocus();
    });

    it('takes a date typed by hand, whole or a day and a month, and tells what is not a date', async () => {
      onDecemberThird();
      const api = signedIn();
      answers(api);
      const { user } = renderApp('/search');
      const from = await screen.findByRole('textbox', { name: 'Вылет с' });
      const to = screen.getByRole('textbox', { name: 'Вылет по' });

      await user.clear(from);
      await user.type(from, '18.12');
      await user.tab();
      expect(from).toHaveValue('18.12.2026');
      // «по» now before «с»: said at the field, not corrected silently.
      expect(
        await screen.findByText('«По» раньше, чем «с»: выберите дату не раньше 18.12.2026'),
      ).toBeInTheDocument();
      expect(to).toHaveAttribute('aria-invalid', 'true');

      // Enter after a day and a month: the date, no search with the one before it.
      await user.clear(to);
      await user.type(to, '2.1{Enter}');
      expect(to).toHaveValue('02.01.2027');
      expect(requests(api, 'POST /api/search')).toHaveLength(0);
      await waitFor(() => expect(to).not.toHaveAttribute('aria-invalid', 'true'));

      await user.clear(from);
      await user.type(from, '31.11');
      await user.tab();
      expect(from).toHaveValue('31.11');
      expect(
        await screen.findByText('Укажите первую дату вылета — например, 10.12.2026'),
      ).toBeInTheDocument();
      expect(from).toHaveAttribute('aria-invalid', 'true');

      // A whole date is the value at once; the search goes with it.
      await user.clear(from);
      await user.type(from, '28.12.2026');
      await chooseVietnam(user);
      await user.click(screen.getByRole('button', { name: 'Найти туры' }));
      await screen.findByRole('article', { name: 'Ttc Lotus' });
      expect(requests(api, 'POST /api/search')[0]!.body).toMatchObject({
        checkIn: { from: '2026-12-28', to: '2027-01-02' },
      });
    });
  });

  // Each of these is a heavy request to the suppliers: not again by itself on a return to the tab.
  it('does not ask the days of the calendar again by itself when the tab is focused again', async () => {
    const api = signedIn();
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: { dates: [], days: [], suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }] },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await waitFor(() =>
      expect(requests(api, 'GET /api/search/departure-prices').length).toBeGreaterThan(0),
    );
    await waitFor(() =>
      expect(requests(api, 'GET /api/search/departure-dates').length).toBeGreaterThan(0),
    );
    await new Promise((done) => setTimeout(done, 600));
    const before = {
      dates: requests(api, 'GET /api/search/departure-dates').length,
      prices: requests(api, 'GET /api/search/departure-prices').length,
    };

    // 31 minutes on: both are stale (5 and 30 minutes).
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 60 * 1_000 });
    try {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await new Promise((done) => setTimeout(done, 100));
    } finally {
      focusManager.setFocused(undefined);
      vi.useRealTimers();
    }

    expect(requests(api, 'GET /api/search/departure-dates')).toHaveLength(before.dates);
    expect(requests(api, 'GET /api/search/departure-prices')).toHaveLength(before.prices);
  });

  // Part 81: the colours come with the days of departure, not after the prices of the days.
  it('colours the days by the seats at once, tells the prices once they come, not those of the other conditions while the new load', async () => {
    onDecemberThird();
    const api = signedIn();
    const month = bishkekDate(7).slice(0, 7);
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [`${month}-10`],
        days: [{ date: `${month}-10`, seats: 'seats' }],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    // Every answer of the prices held until the test lets it go.
    const held: { nights: string | null; answer: () => void }[] = [];
    api.on(
      'GET',
      '/search/departure-prices',
      (_init, url) =>
        new Promise<MockResponse>((resolve) => {
          const body = {
            month: url.searchParams.get('month'),
            days:
              url.searchParams.get('month') === month
                ? [
                    {
                      date: `${month}-10`,
                      price: 1250,
                      currency: 'USD',
                      priceKgs: 109_375,
                      nights: 7,
                      supplier: 'kompas',
                    },
                  ]
                : [],
            suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
          };
          held.push({
            nights: url.searchParams.get('nightsFrom'),
            answer: () => resolve({ status: 200, body }),
          });
        }),
    );
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    await user.click(to);
    // No price yet: the day coloured by its seats, nothing under the number, the prices loading.
    const ten = await screen.findByRole('button', { name: /, есть места$/ });
    expect(ten).toHaveAttribute('data-day', 'seats');
    expect(ten.querySelector('[data-day-price]')).toBeNull();
    expect(screen.getByText('· цены загружаются…')).toBeInTheDocument();
    await waitFor(() => expect(held.length).toBeGreaterThan(0));
    for (const one of held.splice(0)) one.answer();
    const priced = await screen.findByRole('button', { name: /, есть места, туры от / });
    expect(priced).toHaveAttribute('data-day', 'seats');
    expect(priced.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(1250, 'USD'));

    // Other nights: the seats alone until their prices come, not the price of the nights before.
    await user.clear(screen.getByRole('textbox', { name: 'Ночей от' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей от' }), '12');
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '14');
    await waitFor(() => expect(held.some((one) => one.nights === '12')).toBe(true));
    await user.click(to);
    const again = await screen.findByRole('button', { name: /, есть места$/ });
    expect(again).toHaveAttribute('data-day', 'seats');
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
    for (const one of held.splice(0)) one.answer();
  });

  it('asks the months again, once the conditions change, only as many as the last two opened and the first ones', async () => {
    const api = signedIn();
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: { dates: [], days: [], suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }] },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    await user.click(to);
    for (let step = 0; step < 4; step += 1) {
      await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    }
    const prices = () => requests(api, 'GET /api/search/departure-prices').length;
    await waitFor(() => expect(prices()).toBeGreaterThanOrEqual(1 + 4));
    const settled = prices();

    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await waitFor(() => expect(prices()).toBeGreaterThan(settled));
    await new Promise((done) => setTimeout(done, 300));

    // The first months and the last OPENED_MONTHS_MAX opened: none of the four months turned past.
    const again = requests(api, 'GET /api/search/departure-prices')
      .slice(settled)
      .map((call) => call.search);
    expect(again.length).toBeLessThanOrEqual(
      firstMonths(bishkekDate(0)).length + OPENED_MONTHS_MAX,
    );
  });

  it('says while the days with departures load, when the suppliers show none, and when none answered', async () => {
    const api = signedIn();
    let answer: (response: MockResponse) => void = () => undefined;
    // The prices of the days: no tour of Vietnam; of Turkey nobody answered.
    api.on('GET', '/search/departure-prices', (_init, url) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: url.searchParams.get('country') !== 'Турция' },
        ],
      },
    }));
    api.on(
      'GET',
      '/search/departure-dates',
      () =>
        new Promise<MockResponse>((resolve) => {
          answer = resolve;
        }),
    );
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    expect(await screen.findByText('Даты вылетов загружаются…')).toBeInTheDocument();
    answer({
      status: 200,
      body: {
        dates: [],
        days: [],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    expect(
      await screen.findByText('Вылетов на ближайшие даты поставщики не показывают'),
    ).toBeInTheDocument();

    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [],
        days: [],
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', ok: false },
          { supplier: 'crystalbay', name: 'Crystal Bay', ok: false },
        ],
      },
    });
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'Турция' }));

    expect(await screen.findByText('Даты вылетов не получены')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Цвета дней календаря' })).toBeNull();
    await user.click(screen.getByRole('textbox', { name: 'Вылет с' }));
    expect(document.querySelectorAll('[data-day]')).toHaveLength(0);
  });

  // Stage 10, part 79 — the owner, 2026-12-09, of China from Almaty: every day of December grey,
  // the search of 9–31.12 found a tour of 23.12. «Поиск нашёл тур на день D → день D подсвечен» —
  // part 81: its price under the number, the colour that of its seats.
  it('tells the price of the day the search found a tour on though the prices of the days gave none, while the calendar asks what the search asked', async () => {
    const api = signedIn();
    answers(api);
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [CHECK_IN],
        days: [{ date: CHECK_IN, seats: 'seats' }],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    // The prices of the days: every supplier answered, no tour.
    api.on('GET', '/search/departure-prices', (_init, url) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    }));
    const { user } = renderApp('/search');
    const number = String(Number(CHECK_IN.slice(8, 10)));
    // The day of the search in the calendar of «Вылет по»: turned to its month the first time only
    // — the calendar keeps the month it shows.
    const open = async (turn: boolean) => {
      await user.click(screen.getByRole('textbox', { name: 'Вылет по' }));
      if (turn && CHECK_IN.slice(0, 7) !== bishkekDate(7).slice(0, 7)) {
        await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
      }
    };
    const dayOf = () =>
      screen.findByRole('button', { name: new RegExp(`^${number} \\S+ \\d{4}, `) });
    await chooseVietnam(user);
    await open(true);
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('title', 'есть места'));
    expect(await dayOf()).toHaveAttribute('data-day', 'seats');
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    await screen.findByRole('article', { name: 'Ttc Lotus' });

    // The cheapest of the day of the search: Kompas, 1 909 USD.
    await open(false);
    const lit = await dayOf();
    expect(lit).toHaveAttribute('data-day', 'seats');
    expect(lit).toHaveAttribute('title', `есть места, туры от ${priceText(1909, 'USD')}, Kompas`);
    expect(lit.querySelector('[data-day-price]')?.textContent).toBe(shortPrice(1909, 'USD'));
    expect(requests(api, `GET /api/searches/${SEARCH_ID}/panel`)).toHaveLength(1);
    await user.keyboard('{Escape}');

    // Other nights than those of the search: the calendar asks of them, the search is not theirs.
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await open(false);
    await waitFor(async () => expect(await dayOf()).toHaveAttribute('title', 'есть места'));
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
  });

  it('does not light the calendar by a search of stars: the calendar asks without them', async () => {
    const api = signedIn();
    answers(api);
    api.on('GET', '/search/departure-dates', {
      status: 200,
      body: {
        dates: [CHECK_IN],
        days: [{ date: CHECK_IN, seats: 'seats' }],
        suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
      },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);
    await user.click(screen.getByRole('checkbox', { name: '4★' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    await screen.findByRole('article', { name: 'Ttc Lotus' });

    await user.click(screen.getByRole('textbox', { name: 'Вылет по' }));
    if (CHECK_IN.slice(0, 7) !== bishkekDate(7).slice(0, 7)) {
      await user.click(await screen.findByRole('button', { name: 'Следующий месяц' }));
    }
    const number = String(Number(CHECK_IN.slice(8, 10)));
    const day = await screen.findByRole('button', {
      name: new RegExp(`^${number} \\S+ \\d{4}, `),
    });
    expect(day).toHaveAttribute('data-day', 'seats');
    expect(day).toHaveAttribute('title', 'есть места');
    expect(document.querySelectorAll('[data-day-price]')).toHaveLength(0);
  });

  // Part 79, cut down in part 81: the owner's photo of 2026-12-09 showed «не продаются 0» where the
  // search found 91 hotels — by date a supplier does not answer a row of every day.
  it('tells an administrator only what each supplier read by date — the rows and those not sold; no day grey or dashed', async () => {
    onDecemberThird();
    const month = bishkekDate(7).slice(0, 7);
    // As the server of part 81 answers: the counts of part 79 at 0, no days not checked.
    const pricesOf = (url: URL) => ({
      status: 200,
      body: {
        month: url.searchParams.get('month'),
        days: [],
        suppliers: [
          {
            supplier: 'kompas',
            name: 'Kompas',
            ok: true,
            counts: { rows: 1, dropped: 0, topUps: 0, toppedUp: 0, unchecked: 0 },
          },
        ],
      },
    });
    for (const who of [MANAGER, STAFF]) {
      const api = signedIn(who);
      api.on('GET', '/search/departure-dates', {
        status: 200,
        body: {
          dates: [`${month}-20`, `${month}-21`],
          days: [
            { date: `${month}-20`, seats: 'seats' },
            { date: `${month}-21`, seats: 'few' },
          ],
          suppliers: [{ supplier: 'kompas', name: 'Kompas', ok: true }],
        },
      });
      api.on('GET', '/search/departure-prices', (_init, url) => pricesOf(url));
      const { user, unmount } = renderApp('/search');
      await chooseVietnam(user);

      // Once the prices are in, the legend is the seats alone.
      const legend = await screen.findByRole('group', { name: 'Цвета дней календаря' });
      await waitFor(() =>
        expect(
          within(legend)
            .getAllByText(/./)
            .map((line) => line.textContent),
        ).toEqual(['есть места', 'мало мест']),
      );
      await user.click(screen.getByRole('textbox', { name: 'Вылет по' }));
      expect((await screen.findByRole('button', { name: /, есть места$/ })).textContent).toBe('20');
      expect(screen.getByRole('button', { name: /, мало мест$/ }).textContent).toBe('21');
      // Every coloured day is coloured by its seats (part 81): no kind of parts 77/79 is left.
      for (const day of document.querySelectorAll('[data-day]')) {
        expect(DEPARTURE_SEATS).toContain(day.getAttribute('data-day'));
      }
      const counts = () => document.querySelector('[data-price-counts]');
      if (who.role === 'admin') {
        // The calendar shows two months side by side (part 91): both read.
        const later = nextMonth(month);
        await waitFor(() =>
          expect(counts()?.textContent).toBe(
            `Цены дней у поставщиков: ${month.slice(5)}.${month.slice(0, 4)}, Kompas: строк по датам 1, не продаются 0; ${later.slice(5)}.${later.slice(0, 4)}, Kompas: строк по датам 1, не продаются 0`,
          ),
        );
      } else {
        expect(counts()).toBeNull();
      }
      unmount();
      vi.unstubAllGlobals();
    }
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
    await openMore(user);
    await user.click(await screen.findByRole('checkbox', { name: 'Crystal Bay' }));
    expect(screen.getByRole('button', { name: /^Ещё параметры/ })).toHaveTextContent(
      'заполнено: 1',
    );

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
    // What the card is for, and its cheapest variant in words (the owner's remarks 1 and 5).
    expect(card.getByText('за 2 взрослых, 7 ночей')).toBeInTheDocument();
    expect(
      card.getByText(
        `Самый дешёвый: ${daysText(CHECK_IN, null)}, 7 ночей, Питание на базе завтрака (BB)`,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('article').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Ttc Lotus',
      'Sea Star',
    ]);
    // A card of no stored facts has no place for them.
    const star = within(screen.getByRole('article', { name: 'Sea Star' }));
    expect(star.queryByRole('button', { name: /Фото отеля/ })).toBeNull();
    expect(star.queryByText(/Рейтинг/)).toBeNull();
    // Nothing stored of it: quiet words in their place, not an empty card.
    expect(star.getByText('Фото пока нет')).toBeInTheDocument();
    expect(star.getByText('Описания отеля пока нет')).toBeInTheDocument();
    // The button of the variants says what it opens.
    expect(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' })).toHaveTextContent(
      'Варианты (2)',
    );

    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    const table = within(card.getByRole('table', { name: 'Варианты отеля Ttc Lotus' }));
    const rows = table.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Kompas')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Чартер')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('VN: Фукуок из Бишкека (BLOCK)')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(formatDay(CHECK_IN))).toBeInTheDocument();
    expect(within(rows[0]!).getByText('7 ночей')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Superior')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Питание на базе завтрака (BB)')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('2 взрослых')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Отель: есть')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Рейс туда: мало')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Обратно: под запрос')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Crystal Bay')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Регулярный рейс')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('2 100 USD')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Скрыть варианты: Ttc Lotus' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('shows the placement of the supplier under the room and how the children sleep (stage 10, part 73)', async () => {
    const api = signedIn();
    answers(api, {
      ...PANEL,
      offers: [
        panelOffer(
          { ...LOTUS_KOMPAS, childrenAges: [5, 8] },
          {
            placement: '2+2(2-11,99)E-BED(2-11,99)NO E-BED',
            childBed: { bed: 'shared', children: 1 },
          },
        ),
        panelOffer(
          { ...LOTUS_CRYSTAL, room: 'Deluxe DBL', childrenAges: [5, 8] },
          {
            flightKind: 'regular',
            program: 'VN: Phu Quoc GDS',
            placement: 'DBL',
            childBed: { bed: 'own', children: 2 },
          },
        ),
        PANEL.offers[2]!,
      ],
    });
    const { user } = renderApp('/search');
    const card = within(await searchVietnam(user));

    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    const rows = within(card.getByRole('table', { name: 'Варианты отеля Ttc Lotus' }))
      .getAllByRole('row')
      .slice(1);
    const first = within(rows[0]!);
    expect(first.getByText('Superior')).toBeInTheDocument();
    expect(first.getByText('2+2(2-11,99)E-BED(2-11,99)NO E-BED')).toBeInTheDocument();
    expect(first.getByText('ребёнок без отдельной кровати')).toBeInTheDocument();
    const second = within(rows[1]!);
    expect(second.getByText('Deluxe DBL')).toBeInTheDocument();
    // The name of the room says the placement: not again under it.
    expect(second.queryByText('DBL')).toBeNull();
    expect(second.getByText('у детей свои места')).toBeInTheDocument();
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
    const filters = within(screen.getByRole('group', { name: 'Фильтры результатов' }));

    await user.selectOptions(filters.getByRole('combobox', { name: 'Питание' }), 'breakfast');
    expect(screen.queryByRole('article', { name: 'Sea Star' })).toBeNull();

    await user.selectOptions(filters.getByRole('combobox', { name: 'Питание' }), '');
    await user.click(filters.getByRole('checkbox', { name: 'Только чартер' }));
    expect(screen.getByRole('article', { name: 'Sea Star' })).toBeInTheDocument();
    await user.click(filters.getByRole('checkbox', { name: /^Только с местами/ }));
    expect(await screen.findByText('Под фильтры ничего не подходит')).toBeInTheDocument();
    // The filters on are counted, and reset at once.
    expect(
      within(screen.getByRole('region', { name: 'Фильтры результатов' })).getByText('включено: 2'),
    ).toBeInTheDocument();
    // The suppliers have offers, all hidden by the filters: not «ничего не нашёл».
    expect(summaryBlock().getAllByText('нет вариантов по фильтрам списка').length).toBeGreaterThan(
      0,
    );
    expect(summaryBlock().queryByText('ничего не нашёл')).toBeNull();
    expect(requests(api, 'POST /api/search')).toHaveLength(1);
    await user.click(screen.getAllByRole('button', { name: 'Сбросить фильтры' })[0]!);
    expect(screen.getByRole('article', { name: 'Sea Star' })).toBeInTheDocument();
  });

  it('orders by stars, groups by resort, and shows the prices in som', async () => {
    const api = signedIn();
    answers(api);
    const { user } = renderApp('/search');
    await searchVietnam(user);
    const toolbar = within(screen.getByRole('toolbar', { name: 'Найденные туры' }));
    // What the currency switch is: «Цена в:» (the owner's remark 3).
    expect(toolbar.getByText('Цена в:')).toBeInTheDocument();
    expect(toolbar.getByRole('button', { name: 'Сводка по поставщикам' })).toBeInTheDocument();

    await user.click(toolbar.getByRole('switch', { name: 'Сгруппировать по курортам' }));
    expect(screen.getByRole('region', { name: 'Дуонг Донг' })).toBeInTheDocument();
    await user.click(toolbar.getByText('сомах'));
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
    expect(card.getByText('включая доплаты 200 USD')).toBeInTheDocument();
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
    const running = within(screen.getByRole('status', { name: 'Идёт поиск у поставщиков' }));
    expect(await running.findByText('Crystal Bay: ответил, туров 89')).toBeInTheDocument();
    expect(running.getByText('Kompas: ищет…')).toBeInTheDocument();
    expect(running.getByText('найдено туров: 89')).toBeInTheDocument();
    expect(
      running.getByText('Поиск спрашивает всех поставщиков сразу и занимает до 30 секунд.'),
    ).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '{Enter}');
    expect(requests(api, 'POST /api/search')).toHaveLength(1);

    answer({ status: 200, body: RESULTS });

    expect(await screen.findByRole('article', { name: 'Ttc Lotus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Найти туры' })).toBeEnabled();
  });

  // Stage 10, part 91 (the owner, 2026-12-10: «нет валидаций»): each error at its field, none sent.
  it('checks the form before asking the server: each error at its field, the focus at the first', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');
    await screen.findByRole('combobox', { name: /^Город вылета/ });
    await user.clear(screen.getByRole('textbox', { name: 'Ночей от' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей от' }), '12');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Детей' }), '2');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Возраст ребёнка 1' }), '6');
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), 'много');

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByText('Выберите город вылета')).toBeInTheDocument();
    expect(screen.getByText('Выберите страну')).toBeInTheDocument();
    expect(
      screen.getByText('«От» больше, чем «до»: ночей «до» — не меньше 12'),
    ).toBeInTheDocument();
    expect(screen.getByText('Бюджет — число больше нуля')).toBeInTheDocument();
    // The age not chosen: at its own select, the first child's is right.
    const second = screen.getByRole('combobox', { name: 'Возраст ребёнка 2' });
    expect(second).toHaveAttribute('aria-invalid', 'true');
    expect(second).toHaveAccessibleDescription('Укажите возраст');
    expect(screen.getByRole('combobox', { name: 'Возраст ребёнка 1' })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
    // Of the nights, the last is wrong: it is marked, the message read with it.
    const nightsTo = screen.getByRole('textbox', { name: 'Ночей до' });
    expect(nightsTo).toHaveAttribute('aria-invalid', 'true');
    expect(nightsTo).toHaveAccessibleErrorMessage(
      '«От» больше, чем «до»: ночей «до» — не меньше 12',
    );
    expect(screen.getByRole('textbox', { name: 'Ночей от' })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
    // The focus at the first field refused: the city.
    expect(screen.getByRole('combobox', { name: /^Город вылета/ })).toHaveFocus();
    expect(requests(api, 'POST /api/search')).toHaveLength(0);

    // Fixed, the errors go at once, without a new search.
    await user.clear(nightsTo);
    await user.type(nightsTo, '14');
    await user.selectOptions(second, '9');
    await waitFor(() => expect(nightsTo).not.toHaveAttribute('aria-invalid', 'true'));
    expect(second).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('Укажите возраст')).toBeNull();
    expect(requests(api, 'POST /api/search')).toHaveLength(0);
  });

  it('tells the error of a field once it is left, before a search is asked', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');
    const nightsTo = await screen.findByRole('textbox', { name: 'Ночей до' });
    await user.clear(nightsTo);
    await user.type(nightsTo, '40');
    // Not while typing.
    expect(nightsTo).not.toHaveAttribute('aria-invalid', 'true');
    await user.tab();

    expect(await screen.findByText('Ночей «до» — число от 1 до 30')).toBeInTheDocument();
    expect(nightsTo).toHaveAttribute('aria-invalid', 'true');
    // The city and the country, not touched, say nothing yet.
    expect(screen.queryByText('Выберите город вылета')).toBeNull();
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
    expect(screen.getByRole('textbox', { name: 'Вылет с' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(requests(api, 'POST /api/search')).toHaveLength(1);
  });

  it('puts the refusals of the server at their fields, and lets each go once its field changes', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 400,
      body: {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Validation failed',
        issues: [
          { path: ['checkIn', 'to'], code: 'too_big', message: 'At most 31 days' },
          { path: ['adults'], code: 'too_big', message: 'Too many' },
        ],
      },
    });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    const last = formDayText(plusDays(bishkekDate(1), 30));
    expect(
      await screen.findByText(`Вылет — не больше 31 дней подряд: «по» не позже ${last}`),
    ).toBeInTheDocument();
    const to = screen.getByRole('textbox', { name: 'Вылет по' });
    expect(to).toHaveAttribute('aria-invalid', 'true');
    expect(to).toHaveAccessibleErrorMessage(
      `Вылет — не больше 31 дней подряд: «по» не позже ${last}`,
    );
    expect(screen.getByRole('combobox', { name: 'Взрослых' })).toHaveAccessibleDescription(
      'Взрослых от 1 до 9',
    );
    // Not lost in a message of the whole form.
    expect(screen.queryByText('Проверьте поля формы')).toBeNull();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Взрослых' }), '3');
    await waitFor(() => expect(screen.queryByText('Взрослых от 1 до 9')).toBeNull());
    expect(to).toHaveAttribute('aria-invalid', 'true');
  });

  it('says when nothing was found', async () => {
    const api = signedIn();
    answers(api, { ...PANEL, hotels: [], offers: [] }, { ...RESULTS, total: 0, offers: [] });
    const { user } = renderApp('/search');
    await chooseVietnam(user);

    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Найти больше туров' })).toBeNull();
    // What to loosen, as buttons that change the form.
    expect(screen.getByRole('button', { name: 'Ночей шире (±2)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Без бюджета' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Ночей шире (±2)' }));
    expect(screen.getByRole('textbox', { name: 'Ночей от' })).toHaveValue('5');
    expect(screen.getByRole('textbox', { name: 'Ночей до' })).toHaveValue('12');
    await user.click(screen.getByRole('button', { name: 'Даты шире (±3 дня)' }));
    expect(screen.getByLabelText('Вылет по')).toHaveValue(formDayText(bishkekDate(10)));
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

  // «Отели» of the form (stage 10, part 50 — the owner, 2026-12-02: «должен быть весь список
  // отелей которые есть по данному направлению и плюс поиск»).
  describe('«Отели»: every hotel of the direction and a search by the name', () => {
    const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
    const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';
    const LOTUS_AT = [
      { supplierId: KOMPAS, hotelExternalId: '77' },
      { supplierId: CRYSTAL, hotelExternalId: '9' },
    ];
    const listed = (
      name: string,
      fields: Partial<PanelHotelListItem> = {},
    ): PanelHotelListItem => ({
      key: `k:${name}`,
      name,
      stars: '4*',
      resort: 'Фукуок',
      aliases: [],
      agency: null,
      at: [{ supplierId: KOMPAS, hotelExternalId: name }],
      ...fields,
    });
    const LIST = [
      listed('Wyndham Grand', { agency: 'first', stars: '5*' }),
      listed('Ttc Lotus', { key: KOMPAS_LOTUS, aliases: ['TTC Lotus Phu Quoc'], at: LOTUS_AT }),
      listed('Sea Star', { stars: '3*', resort: 'Дуонг Донг' }),
    ];
    const LOTUS = 'Ttc Lotus, 4*, Фукуок';
    const STAR = 'Sea Star, 3*, Дуонг Донг';

    /** The list of the direction; the resorts of the address narrow it, as the server does. */
    function withList(api: FetchMock, hotels: PanelHotelListItem[] = LIST) {
      api.on('GET', '/search/hotel-list', (_init, url) => {
        const resorts = url.searchParams.getAll('resorts');
        return {
          status: 200,
          body: {
            hotels:
              resorts.length === 0 ? hotels : hotels.filter((one) => resorts.includes(one.resort)),
            truncated: false,
          },
        };
      });
    }
    const field = () => within(screen.getByRole('group', { name: 'Отели' }));
    const rows = () =>
      field()
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label'));
    const searchBox = () => field().getByRole('textbox', { name: 'Поиск отеля по названию' });

    it("shows every hotel of the direction once the city and the country are chosen, the agency's first", async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');

      expect(
        await screen.findByText(
          'Выберите город вылета и страну — здесь появятся отели направления.',
        ),
      ).toBeInTheDocument();
      await chooseVietnam(user);

      await field().findAllByRole('checkbox');
      expect(rows()).toEqual(['Wyndham Grand, 5*, Фукуок, Отель турфирмы', LOTUS, STAR]);
      expect(field().getByText('Отелей: 3')).toBeInTheDocument();
      expect(field().getByText('не выбраны — ищем по всем')).toBeInTheDocument();
      expect(requests(api, 'GET /api/search/hotel-list').map((call) => call.search)).toEqual([
        `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Вьетнам')}`,
      ]);
      expect(requests(api, 'GET /api/search/hotels')).toEqual([]);
    });

    it('narrows the list to the resorts chosen', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await field().findByRole('checkbox', { name: STAR });

      await user.click(screen.getByRole('combobox', { name: 'Курорты' }));
      await user.click(await screen.findByRole('option', { name: 'Дуонг Донг' }));

      await waitFor(() => expect(rows()).toEqual([STAR]));
      const last = requests(api, 'GET /api/search/hotel-list').at(-1);
      expect(new URLSearchParams(last?.search).getAll('resorts')).toEqual(['Дуонг Донг']);
    });

    it('narrows by words of the name, Latin or Cyrillic, any of its names, and keeps the hotels chosen', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await user.click(await field().findByRole('checkbox', { name: LOTUS }));
      expect(field().getByText('выбрано 1 из 10')).toBeInTheDocument();

      await user.type(searchBox(), 'сеа');

      await waitFor(() => expect(rows()).toEqual([STAR]));
      expect(field().getByText('Найдено 1 из 3')).toBeInTheDocument();
      const chosen = within(field().getByRole('list', { name: 'Выбранные отели' }));
      expect(chosen.getByText('Ttc Lotus')).toBeInTheDocument();

      await user.clear(searchBox());
      await user.type(searchBox(), 'lotus phu');

      await waitFor(() => expect(rows()).toEqual([LOTUS]));
      expect(field().getByRole('checkbox', { name: LOTUS })).toBeChecked();
      expect(requests(api, 'GET /api/search/hotel-list')).toHaveLength(1);
      expect(requests(api, 'GET /api/search/hotels')).toEqual([]);
    });

    it('is worked from the keyboard: the search, then a box with the space', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await field().findAllByRole('checkbox');

      searchBox().focus();
      await user.keyboard('lotus');
      await waitFor(() => expect(rows()).toEqual([LOTUS]));
      await user.tab();
      expect(field().getByRole('checkbox', { name: LOTUS })).toHaveFocus();
      await user.keyboard(' ');

      expect(field().getByRole('checkbox', { name: LOTUS })).toBeChecked();
    });

    it('forgets the hotels chosen when the country changes', async () => {
      const api = signedIn();
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await user.click(await field().findByRole('checkbox', { name: LOTUS }));

      await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
      await user.click(await screen.findByRole('option', { name: 'Турция' }));

      await field().findAllByRole('checkbox');
      expect(field().queryByRole('list', { name: 'Выбранные отели' })).toBeNull();
      expect(field().getByRole('checkbox', { name: LOTUS })).not.toBeChecked();
      const last = requests(api, 'GET /api/search/hotel-list').at(-1);
      expect(new URLSearchParams(last?.search).get('country')).toBe('Турция');
    });

    it('searches the hotels chosen as before: their keys, names and ids at the suppliers', async () => {
      const api = signedIn();
      answers(api);
      withList(api);
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await user.click(await field().findByRole('checkbox', { name: LOTUS }));
      await user.click(field().getByRole('checkbox', { name: STAR }));

      await user.click(screen.getByRole('button', { name: 'Найти туры' }));

      await screen.findByRole('article', { name: 'Ttc Lotus' });
      const body = requests(api, 'POST /api/search')[0]?.body as { hotels: unknown };
      expect(body.hotels).toEqual([
        { key: KOMPAS_LOTUS, name: 'Ttc Lotus', at: LOTUS_AT },
        {
          key: 'k:Sea Star',
          name: 'Sea Star',
          at: [{ supplierId: KOMPAS, hotelExternalId: 'Sea Star' }],
        },
      ]);
    });

    it('stops at the limit of the search with a hint; a hotel is taken off, «Снять все» clears', async () => {
      const api = signedIn();
      withList(
        api,
        Array.from({ length: SEARCH_PANEL_HOTELS_MAX + 1 }, (_, index) =>
          listed(`Hotel ${index + 1}`),
        ),
      );
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      const boxes = await field().findAllByRole('checkbox');

      for (const box of boxes.slice(0, SEARCH_PANEL_HOTELS_MAX)) await user.click(box);

      expect(boxes[SEARCH_PANEL_HOTELS_MAX]).toBeDisabled();
      expect(
        field().getByText(
          'Выбрано 10 отелей — это предел поиска. Снимите один, чтобы выбрать другой.',
        ),
      ).toBeInTheDocument();
      await user.click(field().getByRole('button', { name: 'Убрать «Hotel 1»' }));
      expect(boxes[0]).not.toBeChecked();
      expect(boxes[SEARCH_PANEL_HOTELS_MAX]).toBeEnabled();
      await user.click(field().getByRole('button', { name: 'Снять все' }));
      expect(boxes.filter((box) => (box as HTMLInputElement).checked)).toEqual([]);
    });

    it('shows a hundred hotels at a time', async () => {
      const api = signedIn();
      withList(
        api,
        Array.from({ length: 130 }, (_, index) =>
          listed(`Hotel ${String(index + 1).padStart(3, '0')}`),
        ),
      );
      const { user } = renderApp('/search');
      await chooseVietnam(user);

      expect(await field().findAllByRole('checkbox')).toHaveLength(100);
      await user.click(field().getByRole('button', { name: 'Показать ещё (осталось 30)' }));

      expect(field().getAllByRole('checkbox')).toHaveLength(130);
    });

    it('says while the list loads, that it failed with a retry, and that a direction has none', async () => {
      const api = signedIn();
      let answer: (reply: MockResponse) => void = () => undefined;
      api.on(
        'GET',
        '/search/hotel-list',
        () =>
          new Promise<MockResponse>((resolve) => {
            answer = resolve;
          }),
      );
      const { user } = renderApp('/search');
      await chooseVietnam(user);

      expect(await field().findByText('Загружаем отели направления…')).toBeInTheDocument();
      answer({
        status: 500,
        body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
      });
      expect(await field().findByText('Отели не загрузились.')).toBeInTheDocument();

      withList(api, []);
      await user.click(field().getByRole('button', { name: 'Повторить' }));

      expect(
        await field().findByText('В каталогах поставщиков у этого направления нет отелей.'),
      ).toBeInTheDocument();
    });

    it('offers the names alike when no hotel of the list has the words', async () => {
      const api = signedIn();
      withList(api);
      api.on('GET', '/search/hotels', {
        status: 200,
        body: {
          hotels: [
            {
              key: 'k:alike',
              name: 'Lotus Garden',
              stars: null,
              resort: 'Фукуок',
              at: [{ supplierId: KOMPAS, hotelExternalId: '88' }],
            },
          ],
        },
      });
      const { user } = renderApp('/search');
      await chooseVietnam(user);
      await field().findAllByRole('checkbox');

      await user.type(searchBox(), 'lotsu');

      expect(
        await field().findByText('Точно таких названий нет. Похожие в этой стране:'),
      ).toBeInTheDocument();
      await user.click(field().getByRole('checkbox', { name: 'Lotus Garden, Фукуок' }));
      expect(requests(api, 'GET /api/search/hotels').at(-1)?.search).toBe(
        `?country=${encodeURIComponent('Вьетнам')}&q=lotsu`,
      );
      const chosen = within(field().getByRole('list', { name: 'Выбранные отели' }));
      expect(chosen.getByText('Lotus Garden')).toBeInTheDocument();
    });
  });

  it('finds every variant of one hotel under its card at its first opening (stage 10, part 84)', async () => {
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

    expect(await card.findByText('Bungalow')).toBeInTheDocument();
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

    await card.findByText('Bungalow');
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
    await openMore(user);
    await user.click(await screen.findByRole('checkbox', { name: 'Crystal Bay' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    const card = within(await screen.findByRole('article', { name: 'Ttc Lotus' }));
    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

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
    await openMore(user);

    await user.click(await screen.findByRole('checkbox', { name: 'Crystal Bay' }));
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
    expect(await dialog.findByRole('heading', { name: 'Ttc Lotus' })).toBeInTheDocument();
    // The labels say what the values are (the owner's remark 6).
    const city = dialog.getByText('Город вылета').parentElement as HTMLElement;
    expect(within(city).getByText('Бишкек')).toBeInTheDocument();
    const direction = dialog.getByText('Направление').parentElement as HTMLElement;
    expect(within(direction).getByText('Вьетнам, Фукуок')).toBeInTheDocument();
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
      assignedManager: null,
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
      await dialog.findByRole('heading', { name: 'Ttc Lotus' });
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
  // «Скопировать шаблон», «в подборку» and «Перейти к поставщику» (stage 10, part 58).
  describe('the text for the customer and the page of the supplier', () => {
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
    const TEXT = 'Фукуок из Бишкека\n\nTtc Lotus 4* (Фукуок)\n1 909 USD';
    // The block of the hotel alone (stage 10, part 73).
    const HOTEL = 'Ttc Lotus 4* (Фукуок)\nBB    Superior\n1 909 USD';
    /** The server's text: the blocks of the hotels alone when they are asked. */
    function texts(api: FetchMock) {
      api.on('POST', '/offers/client-text', (init) => {
        const body = JSON.parse(init.body as string) as { hotelsOnly?: boolean };
        return { status: 200, body: { text: body.hotelsOnly === true ? HOTEL : TEXT } };
      });
    }
    const recheck = {
      offerId: LOTUS_KOMPAS.id,
      status: 'same',
      price: LOTUS_KOMPAS.price,
      currency: 'USD',
      newPrice: LOTUS_KOMPAS.price,
      newCurrency: 'USD',
      newPriceKgs: null,
      kgsRate: null,
      error: null,
      checkedAt: CHECKED_AT,
    };

    /**
     * The clipboard of the browser: user-event's own (renderApp sets it up); the text is written
     * by `writeText` (no ClipboardItem here) and read back.
     */
    function clipboard() {
      vi.stubGlobal('ClipboardItem', undefined);
    }
    const copied = () => globalThis.navigator.clipboard.readText();

    function prepared() {
      const api = signedIn();
      answers(api);
      api.on('GET', `/offers/${LOTUS_KOMPAS.id}`, { status: 200, body: details });
      api.on('POST', `/offers/${LOTUS_KOMPAS.id}/recheck`, { status: 200, body: recheck });
      api.on('POST', '/offers/client-text', { status: 200, body: { text: TEXT } });
      return api;
    }

    async function openWindow(user: ReturnType<typeof renderApp>['user']) {
      await user.click(
        summaryBlock().getByRole('button', { name: /^Открыть самый дешёвый тур Kompas/ }),
      );
      const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
      await dialog.findByRole('heading', { name: 'Ttc Lotus' });
      return dialog;
    }

    it('copies the text of the variant made by the server, the price checked first when it is old', async () => {
      const api = prepared();
      clipboard();
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const dialog = await openWindow(user);

      await user.click(dialog.getByRole('button', { name: 'Скопировать шаблон' }));

      expect(await dialog.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(TEXT);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
      });
      // The price was found long ago: checked again before the text, and the manager sees it.
      expect(requests(api, `POST /api/offers/${LOTUS_KOMPAS.id}/recheck`)).toHaveLength(1);
      expect(dialog.getByText('Цена та же: 1 909 USD')).toBeInTheDocument();
    });

    it('says to copy apart the variants the server cannot put under one head', async () => {
      const api = prepared();
      clipboard();
      api.on('POST', '/offers/client-text', {
        status: 409,
        body: { statusCode: 409, code: 'SEARCH_OFFERS_DIFFER', message: 'differ' },
      });
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const dialog = await openWindow(user);

      await user.click(dialog.getByRole('button', { name: 'Скопировать шаблон' }));

      expect(
        await dialog.findByText(
          'У вариантов разный состав туристов или город вылета — копируйте их по отдельности.',
        ),
      ).toBeInTheDocument();
    });

    it('copies the variants marked «в подборку» as one text, five at most', async () => {
      const api = prepared();
      clipboard();
      const { user } = renderApp('/search');
      const card = within(await searchVietnam(user));
      await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
      const boxes = card.getAllByRole('checkbox', { name: /^В подборку:/ });
      expect(boxes).toHaveLength(2);

      await user.click(boxes[1]!);
      await user.click(boxes[0]!);

      const bar = within(screen.getByRole('region', { name: 'В подборке: 2' }));
      await user.click(bar.getByRole('button', { name: 'Скопировать подборку' }));
      expect(await bar.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(TEXT);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_CRYSTAL.id, LOTUS_KOMPAS.id],
      });
      // The mark is the window's too.
      await user.click(screen.getAllByRole('button', { name: /^Открыть тур: Superior/ })[0]!);
      const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
      expect(await dialog.findByRole('checkbox', { name: /^В подборку:/ })).toBeChecked();

      await user.click(screen.getByRole('button', { name: 'Закрыть' }));
      await user.click(bar.getByRole('button', { name: 'Очистить' }));
      expect(screen.queryByRole('region', { name: /^В подборке/ })).toBeNull();
    });

    it('hides the variants the party does not sleep in, marks the rest, and copies only those that fit (stage 10, part 92)', async () => {
      const api = signedIn();
      answers(api, {
        ...PANEL,
        offers: [
          panelOffer(
            { ...LOTUS_KOMPAS, childrenAges: [5, 8] },
            {
              placement: '2+2(2-11,99)E-BED(2-11,99)NO E-BED',
              partyFit: {
                fit: 'fits',
                reason: 'один ребёнок спит с родителями, у остальных свои места',
              },
            },
          ),
          panelOffer(
            { ...LOTUS_CRYSTAL, childrenAges: [5, 8] },
            {
              flightKind: 'regular',
              placement: '2+2(2-11,99) No EXB',
              partyFit: { fit: 'not', reason: 'дети без отдельной кровати' },
            },
          ),
          {
            ...PANEL.offers[2]!,
            childrenAges: [5, 8],
            partyFit: { fit: 'unknown', reason: 'размещение детей не указано' },
          },
        ],
      });
      api.on('POST', '/offers/client-text', { status: 200, body: { text: TEXT } });
      clipboard();
      const { user } = renderApp('/search');
      const card = within(await searchVietnam(user));
      const filters = within(screen.getByRole('group', { name: 'Фильтры результатов' }));

      // On by default: the room without a place for the children is not shown.
      expect(filters.getByRole('checkbox', { name: /^Только подходящие составу/ })).toBeChecked();
      expect(card.queryByText('2 100 USD')).toBeNull();
      // Not known — shown, marked.
      const star = within(screen.getByRole('article', { name: 'Sea Star' }));
      await user.click(star.getByRole('button', { name: 'Показать варианты: Sea Star' }));
      expect(await star.findByText('размещение не указано')).toBeInTheDocument();

      await user.click(filters.getByRole('checkbox', { name: /^Только подходящие составу/ }));
      await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
      const rows = within(card.getByRole('table', { name: 'Варианты отеля Ttc Lotus' }))
        .getAllByRole('row')
        .slice(1);
      expect(within(rows[0]!).getByText('подходит')).toBeInTheDocument();
      expect(
        within(rows[1]!).getByText('не подходит составу: дети без отдельной кровати'),
      ).toBeInTheDocument();
      const boxes = card.getAllByRole('checkbox', { name: /^В подборку:/ });
      await user.click(boxes[0]!);
      await user.click(boxes[1]!);

      // On again: the text for the customer is of the variant that fits alone.
      await user.click(filters.getByRole('checkbox', { name: /^Только подходящие составу/ }));
      const bar = within(screen.getByRole('region', { name: 'В подборке: 2' }));
      await user.click(bar.getByRole('button', { name: 'Скопировать подборку' }));
      expect(await bar.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
      });
    });

    it('copies the hotel alone of the variant by a button of its own beside the template (stage 10, part 73)', async () => {
      const api = prepared();
      texts(api);
      clipboard();
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const dialog = await openWindow(user);

      await user.click(dialog.getByRole('button', { name: 'Скопировать только отель' }));

      expect(await dialog.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(HOTEL);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
        hotelsOnly: true,
      });
      // The template keeps its own button, its own state and its own text.
      await user.click(dialog.getByRole('button', { name: 'Скопировать шаблон' }));
      await waitFor(async () => expect(await copied()).toBe(TEXT));
      expect(requests(api, 'POST /api/offers/client-text')[1]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
      });
    });

    it('copies the template or the hotel alone of a row of the variants, each by its own icon (stage 10, part 73)', async () => {
      const api = prepared();
      texts(api);
      clipboard();
      const { user } = renderApp('/search');
      const card = within(await searchVietnam(user));
      await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
      const row = within(
        within(card.getByRole('table', { name: 'Варианты отеля Ttc Lotus' })).getAllByRole(
          'row',
        )[1]!,
      );
      expect(
        row.getByRole('button', { name: /^Скопировать шаблон: Superior/ }),
      ).toBeInTheDocument();

      await user.click(row.getByRole('button', { name: /^Скопировать только отель: Superior/ }));

      expect(await row.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(HOTEL);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
        hotelsOnly: true,
      });
      expect(
        row.getByRole('button', { name: /^Скопировать шаблон: Superior/ }),
      ).toBeInTheDocument();
    });

    it('copies the hotels alone of the variants marked «в подборку» (stage 10, part 73)', async () => {
      const api = prepared();
      texts(api);
      clipboard();
      const { user } = renderApp('/search');
      const card = within(await searchVietnam(user));
      await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
      const boxes = card.getAllByRole('checkbox', { name: /^В подборку:/ });
      await user.click(boxes[1]!);
      await user.click(boxes[0]!);

      const bar = within(screen.getByRole('region', { name: 'В подборке: 2' }));
      await user.click(bar.getByRole('button', { name: 'Скопировать только отели' }));

      expect(await bar.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(HOTEL);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_CRYSTAL.id, LOTUS_KOMPAS.id],
        hotelsOnly: true,
      });
      expect(bar.getByRole('button', { name: 'Скопировать подборку' })).toBeInTheDocument();
    });

    it('opens the page of the search of the supplier with the variant, and names what to pick there', async () => {
      const api = prepared();
      const url =
        'https://online.kz.kompastour.com/search_tour?TOWNFROMINC=912&STATEINC=32&DOLOAD=1';
      api.on('GET', `/offers/${LOTUS_KOMPAS.id}/supplier-link`, {
        status: 200,
        body: { url, missing: null, choose: { room: 'Superior', meal: 'BB' } },
      });
      const tab = { opener: {} as unknown, location: { href: 'about:blank' } };
      const open = vi.fn(() => tab);
      vi.stubGlobal('open', open);
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const dialog = await openWindow(user);

      expect(await dialog.findByText('Выберите на странице: Superior, BB')).toBeInTheDocument();
      await user.click(dialog.getByRole('button', { name: 'Перейти к поставщику' }));

      expect(open).toHaveBeenCalledWith('about:blank', '_blank');
      await waitFor(() => expect(tab.location.href).toBe(url));
      // Not told where it came from; the price checked first.
      expect(tab.opener).toBeNull();
      expect(requests(api, `POST /api/offers/${LOTUS_KOMPAS.id}/recheck`)).toHaveLength(1);
    });

    it('keeps the button off with why when the address cannot be made', async () => {
      const api = prepared();
      api.on('GET', `/offers/${LOTUS_KOMPAS.id}/supplier-link`, {
        status: 200,
        body: { url: null, missing: 'ids', choose: { room: 'Superior', meal: 'BB' } },
      });
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const dialog = await openWindow(user);

      expect(
        await dialog.findByText('У этого варианта нет данных для страницы поиска поставщика.'),
      ).toBeInTheDocument();
      expect(dialog.getByRole('button', { name: 'Перейти к поставщику' })).toBeDisabled();
    });
  });
});
