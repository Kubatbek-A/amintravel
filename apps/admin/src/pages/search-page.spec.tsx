import type {
  OfferSummary,
  RecheckResponse,
  SearchOptionsResponse,
  SearchResults,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime, formatDay } from '../format.js';
import { bishkekDate } from '../search/search-form-values.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role: the search is theirs too. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const SEARCHED_AT = '2026-10-08T05:00:00.000Z';
const CHECKED_AT = '2026-10-08T05:10:00.000Z';
const CHECK_IN = bishkekDate(30);

const offer = (n: number, fields: Partial<OfferSummary> = {}): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplier: 'kompas',
  hotel: `Hotel ${n}`,
  resort: 'Анталья',
  stars: 5,
  category: '*****',
  room: 'Standard Room',
  meal: 'AI',
  checkIn: CHECK_IN,
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1000 + n,
  currency: 'USD',
  priceKgs: (1000 + n) * 87.5,
  kgsRate: 87.5,
  hotelAvailability: 'yes',
  flightThere: 'few',
  flightBack: 'request',
  instantConfirmation: true,
  hotelLink: null,
  tourLink: null,
  ...fields,
});

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: SEARCHED_AT,
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests: 1,
      offers: 1,
      narrowed: false,
      busy: false,
      error: null,
      skipReason: null,
    },
    {
      supplier: 'crystalbay',
      name: 'Crystal Bay',
      outcome: 'ok',
      requests: 1,
      offers: 1,
      narrowed: false,
      busy: false,
      error: null,
      skipReason: null,
    },
  ],
  total: 2,
  offers: [
    offer(1),
    offer(2, {
      supplier: 'crystalbay',
      hotel: 'Crystal Rubles',
      category: null,
      stars: null,
      price: 60000,
      currency: 'RUB',
      priceKgs: null,
      kgsRate: null,
      instantConfirmation: null,
    }),
  ],
};

const NO_LISTS: SearchOptionsResponse = {
  departures: [],
  countries: [],
  resorts: [],
  meals: [],
  stars: [],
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
    ...(departure === 'Бишкек' ? { countries: ['Египет', 'Турция'] } : {}),
    ...(departure === 'Бишкек' && country === 'Турция'
      ? { resorts: ['Анталья', 'Кемер'], stars: [4, 5] }
      : {}),
  };
}

function signedIn(who: typeof MANAGER | typeof STAFF = STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: who });
  api.on('GET', '/search/options', (_init, url) => ({ status: 200, body: optionsFor(url) }));
  return api;
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);

/** Opens the section and chooses Bishkek and Turkey. */
async function chooseTurkey(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'Турция' }));
}

const offersTable = () => screen.findByRole('table', { name: 'Предложения' });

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

  it('offers the countries of the chosen city, then the resorts and stars of the country', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');

    await chooseTurkey(user);
    await user.click(screen.getByRole('combobox', { name: 'Курорты' }));

    expect(await screen.findByRole('option', { name: 'Кемер' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '4★' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '5★' })).toBeInTheDocument();
    expect(requests(api, 'GET /api/search/options').map((call) => call.search)).toEqual([
      '',
      `?departure=${encodeURIComponent('Бишкек')}`,
      `?departure=${encodeURIComponent('Бишкек')}&country=${encodeURIComponent('Турция')}`,
    ]);
  });

  it('searches with what the form says and shows the offers', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: RESULTS });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('combobox', { name: 'Курорты' }));
    await user.click(await screen.findByRole('option', { name: 'Кемер' }));
    await user.click(screen.getByRole('checkbox', { name: '5★' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Детей' }), '1');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Возраст ребёнка 1' }), '6');
    await user.clear(screen.getByRole('textbox', { name: 'Ночей до' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '9');
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), '2500');

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    const table = await offersTable();
    expect(requests(api, 'POST /api/search')[0]?.body).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
      resorts: ['Кемер'],
      checkIn: { from: bishkekDate(1), to: bishkekDate(7) },
      nights: { from: 7, to: 9 },
      adults: 2,
      childrenAges: [6],
      meals: [],
      stars: [5],
      budget: { max: 2500, currency: 'USD' },
    });
    expect(screen.getByText('Найдено предложений: 2')).toBeInTheDocument();
    expect(screen.getByText('Kompas: ответил, предложений: 1')).toBeInTheDocument();
    const first = within(table).getByRole('row', { name: /Hotel 1/ });
    expect(within(first).getByText('*****')).toBeInTheDocument();
    expect(within(first).getByText('Standard Room')).toBeInTheDocument();
    expect(within(first).getByText(formatDay(CHECK_IN))).toBeInTheDocument();
    expect(within(first).getByText('7 ноч.')).toBeInTheDocument();
    // The text matcher reads the no-break spaces of the numbers as plain ones.
    expect(within(first).getByText('1 001 USD')).toBeInTheDocument();
    expect(within(first).getByText('≈ 87 588 сом')).toBeInTheDocument();
    expect(within(first).getByText('Отель: есть')).toBeInTheDocument();
    expect(within(first).getByText('Туда: мало')).toBeInTheDocument();
    expect(within(first).getByText('Обратно: под запрос')).toBeInTheDocument();
    expect(within(first).getByText('Мгновенное подтверждение')).toBeInTheDocument();
    expect(within(first).getByText('Kompas')).toBeInTheDocument();
    const second = within(table).getByRole('row', { name: /Crystal Rubles/ });
    expect(within(second).getByText('без звёзд')).toBeInTheDocument();
    expect(within(second).getByText('60 000 RUB')).toBeInTheDocument();
    expect(within(second).getByText('нет курса')).toBeInTheDocument();
    expect(within(second).getByText('Crystal Bay')).toBeInTheDocument();
  });

  it('checks the form before asking the server', async () => {
    const api = signedIn();
    const { user } = renderApp('/search');
    await screen.findByRole('combobox', { name: /^Город вылета/ });
    await user.clear(screen.getByRole('textbox', { name: 'Ночей от' }));
    await user.type(screen.getByRole('textbox', { name: 'Ночей от' }), '12');
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), 'много');

    await user.click(screen.getByRole('button', { name: 'Искать' }));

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
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(await screen.findByText('Первая дата вылета уже прошла')).toBeInTheDocument();
    expect(requests(api, 'POST /api/search')).toHaveLength(1);
  });

  it('marks partial results and says how each supplier answered', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 200,
      body: {
        ...RESULTS,
        partial: true,
        cached: true,
        suppliers: [
          { ...RESULTS.suppliers[0]!, outcome: 'partial', narrowed: true },
          { ...RESULTS.suppliers[1]!, outcome: 'failed', offers: 0, error: 'timeout' },
        ],
      },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(
      await screen.findByText(
        'Результат может быть неполным: не все поставщики ответили полностью.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Kompas: ответил не полностью (диапазон слишком широкий, искали в его части), предложений: 1',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Crystal Bay: не ответил (не успел ответить)')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Тот же запрос недавно уже искали: показан результат от ${formatDateTime(SEARCHED_AT)}.`,
      ),
    ).toBeInTheDocument();
  });

  it('says that a supplier was busy with our own requests, apart from not answering', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 200,
      body: {
        ...RESULTS,
        partial: true,
        suppliers: [
          RESULTS.suppliers[0]!,
          {
            ...RESULTS.suppliers[1]!,
            outcome: 'failed',
            offers: 0,
            error: 'timeout',
            busy: true,
          },
        ],
      },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(
      await screen.findByText(
        'Crystal Bay: не спрошен вовремя — занято нашими запросами (другие поиски в это же время). Повторите поиск.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Crystal Bay: не ответил/)).toBeNull();
  });

  it('keeps the search button off while a search runs', async () => {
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
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Искать' })).toBeDisabled();
    });
    expect(screen.getByText('Ищем у поставщиков…')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Ночей до' }), '{Enter}');
    expect(requests(api, 'POST /api/search')).toHaveLength(1);

    answer({ status: 200, body: RESULTS });

    expect(await offersTable()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Искать' })).toBeEnabled();
  });

  it('says when nothing was found', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: { ...RESULTS, total: 0, offers: [] } });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(
      await screen.findByText('Ничего не найдено. Попробуйте другие даты, ночи или условия.'),
    ).toBeInTheDocument();
  });

  it('shows the names that would work in place of one nobody knows', async () => {
    const api = signedIn();
    api.on('POST', '/search', {
      status: 200,
      body: { kind: 'unknown', field: 'resorts', values: ['Сиде'], options: ['Анталья', 'Кемер'] },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(await screen.findByText('Таких курортов в этой стране нет: Сиде.')).toBeInTheDocument();
    expect(screen.getByText('Есть: Анталья, Кемер')).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'Искать' })).toBeDisabled();
  });

  it('reads further pages of the offers', async () => {
    const api = signedIn();
    const firstPage = Array.from({ length: 50 }, (_, index) => offer(index + 1));
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, total: 51, offers: firstPage },
    });
    api.on('GET', `/searches/${SEARCH_ID}/offers`, {
      status: 200,
      body: { searchId: SEARCH_ID, page: 2, pageSize: 50, total: 51, offers: [offer(51)] },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    await offersTable();

    await user.click(screen.getByRole('button', { name: '2' }));

    expect(
      await within(await offersTable()).findByRole('row', { name: /Hotel 51/ }),
    ).toBeInTheDocument();
    expect(requests(api, `GET /api/searches/${SEARCH_ID}/offers`)[0]?.search).toBe('?page=2');
  });

  it('shows a loader, not an empty body or the old rows, while another page is read', async () => {
    const api = signedIn();
    const firstPage = Array.from({ length: 50 }, (_, index) => offer(index + 1));
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, total: 101, offers: firstPage },
    });
    const release: (() => void)[] = [];
    api.on('GET', `/searches/${SEARCH_ID}/offers`, (_init, url) => {
      const page = Number(url.searchParams.get('page'));
      return new Promise((resolve) => {
        release.push(() =>
          resolve({
            status: 200,
            body: {
              searchId: SEARCH_ID,
              page,
              pageSize: 50,
              total: 101,
              offers: [offer(page + 49)],
            },
          }),
        );
      });
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    await offersTable();

    await user.click(screen.getByRole('button', { name: '2' }));
    expect(await screen.findByLabelText('Загрузка…')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /.*/ })).not.toBeInTheDocument();
    await waitFor(() => expect(release).toHaveLength(1));
    release[0]!();
    expect(
      await within(await offersTable()).findByRole('row', { name: /Hotel 51/ }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '3' }));
    expect(await screen.findByLabelText('Загрузка…')).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Hotel 51/ })).not.toBeInTheDocument();
    await waitFor(() => expect(release).toHaveLength(2));
    release[1]!();
    expect(
      await within(await offersTable()).findByRole('row', { name: /Hotel 52/ }),
    ).toBeInTheDocument();
  });

  it.each<[string, Partial<RecheckResponse>, string]>([
    [
      'the same price',
      { status: 'same', newPrice: 1001, newCurrency: 'USD' },
      'Цена та же: 1 001 USD',
    ],
    [
      'a new price',
      { status: 'changed', newPrice: 1100, newCurrency: 'USD', newPriceKgs: 96250, kgsRate: 87.5 },
      'Цена изменилась: 1 100 USD (≈ 96 250 сом)',
    ],
    ['that the offer is gone', { status: 'unavailable' }, 'Предложение больше недоступно'],
    [
      'that the supplier did not answer',
      { status: 'unconfirmed', error: 'timeout' },
      'Не удалось проверить (поставщик: не успел ответить)',
    ],
  ])('rechecks the price of an offer and shows %s', async (_name, result, text) => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: RESULTS });
    const first = RESULTS.offers[0]!;
    api.on('POST', `/offers/${first.id}/recheck`, {
      status: 200,
      body: {
        offerId: first.id,
        status: 'same',
        price: first.price,
        currency: first.currency,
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
    await chooseTurkey(user);
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    const row = within(await offersTable()).getByRole('row', { name: /Hotel 1/ });

    await user.click(within(row).getByRole('button', { name: 'Перепроверить цену' }));

    expect(await within(row).findByText(text)).toBeInTheDocument();
    expect(requests(api, `POST /api/offers/${first.id}/recheck`)).toHaveLength(1);
  });

  it('says that a rechecked offer is no longer kept', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('POST', `/offers/${RESULTS.offers[0]!.id}/recheck`, {
      status: 404,
      body: { statusCode: 404, code: 'OFFER_NOT_FOUND', message: 'Offer not found' },
    });
    const { user } = renderApp('/search');
    await chooseTurkey(user);
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    const row = within(await offersTable()).getByRole('row', { name: /Hotel 1/ });

    await user.click(within(row).getByRole('button', { name: 'Перепроверить цену' }));

    expect(
      await within(row).findByText(
        'Предложение не найдено: результаты поиска хранятся 30 дней. Повторите поиск.',
      ),
    ).toBeInTheDocument();
  });

  it('keeps the form usable when the search fails', async () => {
    const api = signedIn();
    api.on('POST', '/search', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/search');
    await chooseTurkey(user);

    await user.click(screen.getByRole('button', { name: 'Искать' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Искать' })).toBeEnabled();
    });
  });
});
